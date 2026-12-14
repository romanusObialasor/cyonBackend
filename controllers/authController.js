const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Station = require("../models/Station");
const { sendStationAdminEmail } = require("../utils/emailHelper");
// Helper to generate JWT token
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });
};

// @desc    Register the initial Superadmin (Main Priest) - only works if none exists yet
// @route   POST /api/auth/register-superadmin
// @access  Public (guarded once Superadmin exists)
const registerSuperadmin = async (req, res) => {
  try {
    const existingSuperadmin = await User.findOne({ role: "SUPERADMIN" });
    if (existingSuperadmin) {
      return res.status(400).json({
        success: false,
        message: "A Superadmin account already exists.",
      });
    }

    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please provide name, email, and password.",
      });
    }

    const existingEmail = await User.findOne({ email: email.toLowerCase() });
    if (existingEmail) {
      return res.status(400).json({
        success: false,
        message: "Email is already in use.",
      });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const superadmin = await User.create({
      name,
      email: email.toLowerCase(),
      password: hashedPassword,
      role: "SUPERADMIN",
      assignedStation: null,
    });

    res.status(201).json({
      success: true,
      message: "Superadmin created successfully.",
      token: generateToken(superadmin._id),
      user: {
        id: superadmin._id,
        name: superadmin.name,
        email: superadmin.email,
        role: superadmin.role,
        assignedStation: null,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error registering superadmin.",
    });
  }
};

// @desc    Login for Superadmin or Station Admin
// @route   POST /api/auth/login
// @access  Public
const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please provide both email and password.",
      });
    }

    const user = await User.findOne({ email: email.toLowerCase() }).populate(
      "assignedStation",
      "name profilePic coverImage",
    );

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    res.status(200).json({
      success: true,
      token: generateToken(user._id),
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        assignedStation: user.assignedStation,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Server error during login.",
    });
  }
};

// @desc    Create a Station Admin and assign them to an outstation
// @route   POST /api/auth/station-admins
// @access  Private (SUPERADMIN only)
// @desc    Create a Station Admin and email them their login credentials & station details
// @route   POST /api/auth/station-admins
// @access  Private (SUPERADMIN only)
const createStationAdmin = async (req, res) => {
  try {
    const { name, email, password, assignedStationId } = req.body;

    if (!name || !email || !password || !assignedStationId) {
      return res.status(400).json({
        success: false,
        message: "Name, email, password, and assignedStationId are required.",
      });
    }

    const station = await Station.findById(assignedStationId);
    if (!station) {
      return res.status(404).json({
        success: false,
        message: "Assigned station not found.",
      });
    }

    const existingUser = await User.findOne({
      email: email.toLowerCase().trim(),
    });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: "A user with this email already exists.",
      });
    }

    // Create the Station Admin (User pre-save hook hashes password)
    const stationAdmin = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password,
      role: "STATION_ADMIN",
      assignedStation: station._id,
    });

    // Send email with plain password, role, and station info
    let emailSent = true;
    let emailWarning = null;
    try {
      await sendStationAdminEmail({
        to: stationAdmin.email,
        name: stationAdmin.name,
        email: stationAdmin.email,
        password, // Plain password from request before hashing
        role: stationAdmin.role,
        stationName: station.name,
        stationLocation: station.location || "",
        isNewAccount: true,
      });
    } catch (mailError) {
      emailSent = false;
      emailWarning = `Admin created, but failed to send email: ${mailError.message}`;
      console.error("EMAIL SEND ERROR:", mailError);
    }

    res.status(201).json({
      success: true,
      message: emailSent
        ? "Station Admin created and credentials emailed successfully."
        : emailWarning,
      emailSent,
      user: {
        _id: stationAdmin._id,
        name: stationAdmin.name,
        email: stationAdmin.email,
        role: stationAdmin.role,
        assignedStation: station._id,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error creating Station Admin.",
    });
  }
};

// @desc    Assign or reassign an existing Station Admin to a station & send notification email
// @route   PUT /api/auth/assign-station
// @access  Private (SUPERADMIN only)
const assignStationAdmin = async (req, res) => {
  try {
    const { userId, stationId } = req.body;

    if (!userId || !stationId) {
      return res.status(400).json({
        success: false,
        message: "userId and stationId are required.",
      });
    }

    const [user, station] = await Promise.all([
      User.findById(userId),
      Station.findById(stationId),
    ]);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    if (user.role !== "STATION_ADMIN") {
      return res.status(400).json({
        success: false,
        message:
          "Only users with the STATION_ADMIN role can be assigned to a station.",
      });
    }

    if (!station) {
      return res.status(404).json({
        success: false,
        message: "Station not found.",
      });
    }

    user.assignedStation = station._id;
    await user.save();

    let emailSent = true;
    let emailWarning = null;
    try {
      await sendStationAdminEmail({
        to: user.email,
        name: user.name,
        email: user.email,
        role: user.role,
        stationName: station.name,
        stationLocation: station.location || "",
        isNewAccount: false,
      });
    } catch (mailError) {
      emailSent = false;
      emailWarning = `Station assigned, but failed to send email: ${mailError.message}`;
      console.error("EMAIL SEND ERROR:", mailError);
    }

    res.status(200).json({
      success: true,
      message: emailSent
        ? "Station assigned and notification email sent."
        : emailWarning,
      emailSent,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        assignedStation: station._id,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error assigning station.",
    });
  }
};
// @desc    Get currently logged-in user profile
// @route   GET /api/auth/me
// @access  Private
const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .select("-password")
      .populate("assignedStation", "name profilePic coverImage");

    res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error fetching current user.",
    });
  }
};

// @desc    Get all users (Superadmin only)
// @route   GET /api/auth/users
// @access  Private/Superadmin
const getAllUsers = async (req, res, next) => {
  try {
    const users = await User.find()
      .select("-password")
      .populate("assignedStation", "name location")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: users.length,
      users,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  registerSuperadmin,
  loginUser,
  createStationAdmin,
  getMe,
  getAllUsers,
};
