const Event = require("../models/Event");
const Station = require("../models/Station");
const Media = require("../models/Media");
const cloudinary = require("../config/cloudinary");
const { uploadBufferToCloudinary } = require("../utils/cloudinaryHelper");
const { canManageStation } = require("./stationController");

// @desc    Get a single event folder + all images inside it
// @route   GET /api/events/:eventId
// @access  Public

// @desc    Get all event folders (optionally filtered by ?stationId=...)
// @route   GET /api/events
// @access  Public
const getAllEvents = async (req, res) => {
  try {
    const filter = {};
    if (req.query.stationId) {
      filter.stationId = req.query.stationId;
    }

    const events = await Event.find(filter)
      .populate("stationId", "name profilePic location")
      .populate("createdBy", "name role")
      .sort({ eventDate: -1, createdAt: -1 })
      .lean();

    const eventsWithStats = await Promise.all(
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
      count: eventsWithStats.length,
      events: eventsWithStats,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error fetching events.",
    });
  }
};

const getEventById = async (req, res) => {
  try {
    const { eventId } = req.params;

    const event = await Event.findById(eventId)
      .populate("stationId", "name profilePic coverImage")
      .lean();

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "Event folder not found.",
      });
    }

    const photos = await Media.find({ eventId })
      .populate("uploadedBy", "name role")
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      event,
      station: event.stationId,
      photos,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error fetching event folder.",
    });
  }
};

// @desc    Create an event folder inside a station
// @route   POST /api/events
// @access  Private (SUPERADMIN or assigned STATION_ADMIN)
const createEvent = async (req, res) => {
  try {
    const { stationId, title, description, eventDate } = req.body;

    if (!stationId || !title) {
      return res.status(400).json({
        success: false,
        message: "stationId and event title are required.",
      });
    }

    if (!canManageStation(req.user, stationId)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to create events for this station.",
      });
    }

    const station = await Station.findById(stationId);
    if (!station) {
      return res.status(404).json({
        success: false,
        message: "Station not found.",
      });
    }

    const event = new Event({
      title: title.trim(),
      description: description || "",
      eventDate: eventDate || Date.now(),
      stationId,
      createdBy: req.user._id,
    });

    if (req.file) {
      const folderPath = `cyon-repository/station_${stationId}/event_${event._id}`;
      event.coverImage = await uploadBufferToCloudinary(
        req.file.buffer,
        folderPath,
      );
    }

    await event.save();

    res.status(201).json({
      success: true,
      message: "Event folder created successfully.",
      event,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error creating event folder.",
    });
  }
};

// @desc    Update an event folder
// @route   PUT /api/events/:eventId
// @access  Private (SUPERADMIN or assigned STATION_ADMIN)
const updateEvent = async (req, res) => {
  try {
    const { eventId } = req.params;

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
        message: "You are not authorized to update this event folder.",
      });
    }

    const { title, description, eventDate } = req.body;
    if (title !== undefined) event.title = title.trim();
    if (description !== undefined) event.description = description;
    if (eventDate !== undefined) event.eventDate = eventDate;

    if (req.file) {
      if (event.coverImage?.publicId) {
        await cloudinary.uploader.destroy(event.coverImage.publicId);
      }
      const folderPath = `cyon-repository/station_${event.stationId}/event_${event._id}`;
      event.coverImage = await uploadBufferToCloudinary(
        req.file.buffer,
        folderPath,
      );
    }

    await event.save();

    res.status(200).json({
      success: true,
      message: "Event folder updated successfully.",
      event,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error updating event folder.",
    });
  }
};

// @desc    Delete an event folder and all photos inside it
// @route   DELETE /api/events/:eventId
// @access  Private (SUPERADMIN or assigned STATION_ADMIN)
const deleteEvent = async (req, res) => {
  try {
    const { eventId } = req.params;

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
        message: "You are not authorized to delete this event folder.",
      });
    }

    // 1. Delete all Cloudinary resources inside this event's folder
    const folderPrefix = `cyon-repository/station_${event.stationId}/event_${event._id}`;
    await cloudinary.api.delete_resources_by_prefix(folderPrefix);

    // 2. Delete all Media docs inside this event
    await Media.deleteMany({ eventId: event._id });

    // 3. Delete the Event folder itself
    await Event.findByIdAndDelete(eventId);

    res.status(200).json({
      success: true,
      message: "Event folder and all its photos deleted successfully.",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error deleting event folder.",
    });
  }
};

module.exports = {
  getAllEvents,
  getEventById,
  createEvent,
  updateEvent,
  deleteEvent,
};
