const Station = require("../models/Station");
const Event = require("../models/Event");
const Media = require("../models/Media");
const User = require("../models/User");
const cloudinary = require("../config/cloudinary");
const { uploadBufferToCloudinary } = require("../utils/cloudinaryHelper");

// Helper: Check if logged-in user can manage this station
const canManageStation = (user, stationId) => {
  if (!user) return false;
  if (user.role === "SUPERADMIN") return true;
  return (
    user.role === "STATION_ADMIN" &&
    user.assignedStation &&
    user.assignedStation.toString() === stationId.toString()
  );
};

// @desc    Get all stations (Public main directory)
// @route   GET /api/stations
// @access  Public
const getAllStations = async (req, res) => {
  try {
    const stations = await Station.find().sort({ createdAt: 1 }).lean();

    // Attach eventCount and mediaCount to each station card
    const stationsWithStats = await Promise.all(
      stations.map(async (station) => {
        const [eventCount, mediaCount, admin] = await Promise.all([
          Event.countDocuments({ stationId: station._id }),
          Media.countDocuments({ stationId: station._id }),
          User.findOne({ assignedStation: station._id }).select("name email"),
        ]);

        return {
          ...station,
          eventCount,
          mediaCount,
          stationAdmin: admin || null,
        };
      }),
    );

    res.status(200).json({
      success: true,
      count: stationsWithStats.length,
      stations: stationsWithStats,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error fetching stations.",
    });
  }
};

// @desc    Get a single station + its Event folders
// @route   GET /api/stations/:stationId
// @access  Public
const getStationById = async (req, res) => {
  try {
    const { stationId } = req.params;

    const station = await Station.findById(stationId).lean();
    if (!station) {
      return res.status(404).json({
        success: false,
        message: "Station not found.",
      });
    }

    const [events, stationAdmin] = await Promise.all([
      Event.find({ stationId }).sort({ eventDate: -1, createdAt: -1 }).lean(),
      User.findOne({ assignedStation: stationId }).select("name email"),
    ]);

    // Add photo count and preview thumbnail to each event folder
    const eventsWithCounts = await Promise.all(
      events.map(async (event) => {
        const photoCount = await Media.countDocuments({ eventId: event._id });
        let previewUrl = event.coverImage?.url || "";

        if (!previewUrl) {
          const firstPhoto = await Media.findOne({ eventId: event._id })
            .sort({ createdAt: 1 })
            .select("imageUrl");
          if (firstPhoto) previewUrl = firstPhoto.imageUrl;
        }

        return {
          ...event,
          photoCount,
          previewUrl,
        };
      }),
    );

    res.status(200).json({
      success: true,
      station: {
        ...station,
        stationAdmin: stationAdmin || null,
      },
      events: eventsWithCounts,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error fetching station details.",
    });
  }
};

// @desc    Create a new outstation (with optional coverImage & profilePic)
// @route   POST /api/stations
// @access  Private (SUPERADMIN only)
const createStation = async (req, res) => {
  try {
    const { name, description, location } = req.body;

    if (!name) {
      return res.status(400).json({
        success: false,
        message: "Station name is required.",
      });
    }

    const existing = await Station.findOne({ name: name.trim() });
    if (existing) {
      return res.status(400).json({
        success: false,
        message: "A station with this name already exists.",
      });
    }

    // Create station document first so we have station._id for Cloudinary folder naming
    const station = new Station({
      name: name.trim(),
      description: description || "",
      location: location || "",
      createdBy: req.user._id,
    });

    const folderPath = `cyon-repository/station_${station._id}/branding`;

    // Upload coverImage if provided
    if (req.files && req.files.coverImage && req.files.coverImage[0]) {
      const coverResult = await uploadBufferToCloudinary(
        req.files.coverImage[0].buffer,
        folderPath,
      );
      station.coverImage = coverResult;
    }

    // Upload profilePic if provided
    if (req.files && req.files.profilePic && req.files.profilePic[0]) {
      const profileResult = await uploadBufferToCloudinary(
        req.files.profilePic[0].buffer,
        folderPath,
      );
      station.profilePic = profileResult;
    }

    await station.save();

    res.status(201).json({
      success: true,
      message: "Station created successfully.",
      station,
    });
  } catch (error) {
    console.error("CREATE STATION ERROR:", error);
    console.error("CLOUDINARY ERROR DETAILS:", {
      message: error.message,
      http_code: error.http_code,
      name: error.name,
    });

    res.status(500).json({
      success: false,
      message: error.message || "Error creating station.",
    });
  }
};

// @desc    Update station info, coverImage, or profilePic
// @route   PUT /api/stations/:stationId
// @access  Private (SUPERADMIN or assigned STATION_ADMIN)
const updateStation = async (req, res) => {
  try {
    const { stationId } = req.params;

    if (!canManageStation(req.user, stationId)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to update this station.",
      });
    }

    const station = await Station.findById(stationId);
    if (!station) {
      return res.status(404).json({
        success: false,
        message: "Station not found.",
      });
    }

    const { name, description, location } = req.body;
    if (name !== undefined) station.name = name.trim();
    if (description !== undefined) station.description = description;
    if (location !== undefined) station.location = location;

    const folderPath = `cyon-repository/station_${station._id}/branding`;

    // Replace coverImage if a new one was uploaded
    if (req.files && req.files.coverImage && req.files.coverImage[0]) {
      if (station.coverImage?.publicId) {
        await cloudinary.uploader.destroy(station.coverImage.publicId);
      }
      station.coverImage = await uploadBufferToCloudinary(
        req.files.coverImage[0].buffer,
        folderPath,
      );
    }

    // Replace profilePic if a new one was uploaded
    if (req.files && req.files.profilePic && req.files.profilePic[0]) {
      if (station.profilePic?.publicId) {
        await cloudinary.uploader.destroy(station.profilePic.publicId);
      }
      station.profilePic = await uploadBufferToCloudinary(
        req.files.profilePic[0].buffer,
        folderPath,
      );
    }

    await station.save();

    res.status(200).json({
      success: true,
      message: "Station updated successfully.",
      station,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error updating station.",
    });
  }
};

// @desc    Delete a station and all its events/images
// @route   DELETE /api/stations/:stationId
// @access  Private (SUPERADMIN only)
const deleteStation = async (req, res) => {
  try {
    const { stationId } = req.params;

    const station = await Station.findById(stationId);
    if (!station) {
      return res.status(404).json({
        success: false,
        message: "Station not found.",
      });
    }

    // 1. Delete all Cloudinary resources under this station's folder
    const folderPrefix = `cyon-repository/station_${stationId}`;
    await cloudinary.api.delete_resources_by_prefix(folderPrefix);

    // 2. Delete all media and events in MongoDB
    await Media.deleteMany({ stationId });
    await Event.deleteMany({ stationId });

    // 3. Unassign any station admin linked to this station
    await User.updateMany(
      { assignedStation: stationId },
      { $set: { assignedStation: null } },
    );

    // 4. Delete the station itself
    await Station.findByIdAndDelete(stationId);

    res.status(200).json({
      success: true,
      message: "Station and all its contents deleted successfully.",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error deleting station.",
    });
  }
};

module.exports = {
  getAllStations,
  getStationById,
  createStation,
  updateStation,
  deleteStation,
  canManageStation,
};
