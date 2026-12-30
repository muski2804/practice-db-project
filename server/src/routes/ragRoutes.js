const express = require("express");
const mongoose = require("mongoose");
const {
  ingestController,
  chatController,
  getMyChatSessionsController,
  getMyChatSessionMessagesController,
  getChatSessionsController,
  getChatSessionMessagesController,
} = require("../controllers/ragController");

function tryRequire(filePath) {
  try {
    return require(filePath);
  } catch {
    return null;
  }
}

function escapeRegex(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const authMiddleware = tryRequire("../middleware/authMiddleware") || {};

const protect =
  typeof authMiddleware.protect === "function"
    ? authMiddleware.protect
    : (_req, _res, next) => next();

const adminOnly =
  typeof authMiddleware.adminOnly === "function"
    ? authMiddleware.adminOnly
    : (_req, _res, next) => next();

function extractFallbackToken(req) {
  const xToken = String(req.headers["x-access-token"] || "").trim();
  if (xToken) return xToken;
  const cookies = req.cookies || {};
  return String(
    cookies.token ||
      cookies.jwt ||
      cookies.accessToken ||
      cookies.adminToken ||
      ""
  ).trim();
}

function attachCredentialHeader(req, _res, next) {
  if (!req.headers.authorization) {
    const fallbackToken = extractFallbackToken(req);
    if (fallbackToken) {
      req.headers.authorization = fallbackToken.toLowerCase().startsWith("bearer ")
        ? fallbackToken
        : `Bearer ${fallbackToken}`;
    }
  }
  return next();
}

function hasAnyCredential(req) {
  const authHeader = String(req.headers.authorization || "").trim();
  return Boolean(authHeader || extractFallbackToken(req));
}

function normalizeUserRole(req) {
  if (!req.user) {
    req.ragScope = { userId: null, isAdmin: false, roleScope: "guest" };
    return;
  }

  const rawRole = String(req.user.role || "").trim().toLowerCase();
  const flagAdmin = Boolean(req.user.isAdmin || req.user.is_admin);
  const isAdmin = rawRole === "admin" || flagAdmin;

  if (isAdmin) {
    req.user.role = "admin";
    req.user.isAdmin = true;
  } else if (!req.user.role) {
    req.user.role = "user";
  }

  const userId = String(req.user._id || req.user.id || "").trim() || null;
  req.ragScope = {
    userId,
    isAdmin,
    roleScope: isAdmin ? "admin" : "user",
  };
}

function attachScopedFilter(roleScope) {
  return (req, _res, next) => {
    normalizeUserRole(req);
    const { userId, isAdmin } = req.ragScope || {};
    const safeUserId = userId ? escapeRegex(String(userId)) : "";

    if (roleScope === "admin") {
      const requestedScope = String(req.query?.scope || "mine").toLowerCase();
      if (requestedScope === "all" && isAdmin) {
        req.historyFilter = {};
        return next();
      }

      const idClauses = [];
      if (userId) {
        idClauses.push({ userId: String(userId) });
        if (mongoose.Types.ObjectId.isValid(String(userId))) {
          idClauses.push({
            userId: new mongoose.Types.ObjectId(String(userId)),
          });
        }
        idClauses.push({
          sessionId: { $regex: `^admin[_:]${safeUserId}` },
        });
      }

      req.historyFilter = {
        $and: [
          { roleScope: { $ne: "user" } },
          {
            $or: [
              { roleScope: "admin" },
              ...(idClauses.length > 0
                ? [
                    {
                      $and: [
                        { roleScope: { $exists: false } },
                        { $or: idClauses },
                      ],
                    },
                  ]
                : []),
            ],
          },
        ],
      };
      return next();
    }

    const userClauses = [];
    if (userId) {
      userClauses.push({ userId: String(userId) });
      if (mongoose.Types.ObjectId.isValid(String(userId))) {
        userClauses.push({
          userId: new mongoose.Types.ObjectId(String(userId)),
        });
      }
      userClauses.push({ sessionId: { $regex: `^user[_:]${safeUserId}` } });
    }

    req.historyFilter = {
      $and: [
        { roleScope: { $ne: "admin" } },
        ...(userClauses.length > 0 ? [{ $or: userClauses }] : []),
      ],
    };
    return next();
  };
}

async function optionalAuth(req, res, next) {
  if (req.user) {
    normalizeUserRole(req);
    return next();
  }

  attachCredentialHeader(req, res, () => {});

  if (!hasAnyCredential(req)) {
    normalizeUserRole(req);
    return next();
  }

  if (typeof authMiddleware.optionalProtect !== "function") {
    normalizeUserRole(req);
    return next();
  }

  let finished = false;
  // A token was sent but is expired/invalid. Saving the turn as a guest would
  // make it vanish from the user's history, so ask them to log in again.
  const rejectStaleToken = () =>
    res.status(401).json({
      error: "Your login session has expired. Please log in again to keep your chat history.",
      message: "Your login session has expired. Please log in again.",
      authExpired: true,
    });

  const fallbackRes = {
    status(code) {
      this._status = code;
      return this;
    },
    json(payload) {
      if (finished) return;
      finished = true;
      if (process.env.DEBUG_RAG_AUTH === "true") {
        console.warn(
          "[RAG optionalAuth] Falling back to guest after auth error:",
          this._status || 401,
          payload?.message || ""
        );
      }
      req.user = null;
      return rejectStaleToken();
    },
  };

  try {
    await authMiddleware.optionalProtect(req, fallbackRes, () => {
      if (finished) return;
      finished = true;
      if (!req.user) return rejectStaleToken();
      normalizeUserRole(req);
      return next();
    });
  } catch (err) {
    if (finished) return;
    finished = true;
    if (process.env.DEBUG_RAG_AUTH === "true") {
      console.warn("[RAG optionalAuth] Rejecting invalid token:", err.message);
    }
    req.user = null;
    return rejectStaleToken();
  }
}

const router = express.Router();

router.use(attachCredentialHeader);

router.post("/chat", optionalAuth, chatController);

router.get(
  "/my-sessions",
  protect,
  attachScopedFilter("user"),
  getMyChatSessionsController
);
router.get(
  "/my-sessions/:sessionId",
  protect,
  attachScopedFilter("user"),
  getMyChatSessionMessagesController
);

router.post(
  "/ingest",
  protect,
  adminOnly,
  attachScopedFilter("admin"),
  ingestController
);
router.get(
  "/sessions",
  protect,
  adminOnly,
  attachScopedFilter("admin"),
  getChatSessionsController
);
router.get(
  "/sessions/:sessionId",
  protect,
  adminOnly,
  attachScopedFilter("admin"),
  getChatSessionMessagesController
);

module.exports = router;