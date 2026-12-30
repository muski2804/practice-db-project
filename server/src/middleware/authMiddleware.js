const jwt = require("jsonwebtoken");
const User = require("../models/userModel");

const getToken = (req) => {
  const authorization = String(req.headers.authorization || "").trim();

  if (authorization.toLowerCase().startsWith("bearer ")) {
    const token = authorization.slice(7).trim();
    if (token) return token;
  }

  if (req.cookies) {
    return (
      req.cookies.token ||
      req.cookies.jwt ||
      req.cookies.accessToken ||
      null
    );
  }

  return null;
};

const authenticateUser = async (req) => {
  const token = getToken(req);

  if (!token) return null;

  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing");
  }

  const decoded = jwt.verify(token, process.env.JWT_SECRET);

  const userId = decoded.userId || decoded.id || decoded._id;

  if (!userId) {
    throw new Error("Invalid JWT payload");
  }

  const currentUser = await User.findById(userId).select("-password").lean();

  if (!currentUser) return null;

  req.user = {
    _id: currentUser._id,
    id: currentUser._id,
    userId: currentUser._id,
    name: currentUser.name,
    username: currentUser.username,
    email: currentUser.email,
    role: currentUser.role,
  };

  return req.user;
};

// Required authentication
const protect = async (req, res, next) => {
  try {
    const user = await authenticateUser(req);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Please log in.",
      });
    }

    return next();
  } catch (error) {
    console.error("Authentication error:", error.message);

    return res.status(401).json({
      success: false,
      message: "Authentication failed. Please log in again.",
    });
  }
};

// Optional authentication
const optionalProtect = async (req, _res, next) => {
  try {
    await authenticateUser(req);
  } catch (error) {
    if (process.env.DEBUG_RAG_AUTH === "true") {
      console.warn("Optional authentication fallback to guest:", error.message);
    }
    req.user = null;
  }
  return next();
};

// Admin authorization
const adminOnly = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Please log in.",
    });
  }

  if (String(req.user.role).toLowerCase() !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Administrator access required.",
    });
  }

  return next();
};

module.exports = {
  protect,
  optionalProtect,
  adminOnly,
};