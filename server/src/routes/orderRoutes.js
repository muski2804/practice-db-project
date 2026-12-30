const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const Order = require("../models/orderModel");
const { protect, adminOnly } = require("../middleware/authMiddleware");

let isEmailConfigured = () => false;
let sendOrderConfirmationEmail = null;
let emailLoadError = null;

try {
  const emailService = require("../services/emailService");
  sendOrderConfirmationEmail = emailService.sendOrderConfirmationEmail;
  if (typeof emailService.isEmailConfigured === "function") {
    isEmailConfigured = emailService.isEmailConfigured;
  } else {
    isEmailConfigured = () => typeof sendOrderConfirmationEmail === "function";
  }
} catch (err) {
  emailLoadError = err?.message || String(err);
  console.error("[OrderRoutes] Failed to load ../services/emailService:", err);
  sendOrderConfirmationEmail = null;
}

function escapeRegex(str = "") {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isAdminUser(req) {
  const user = req.user || {};
  return (
    String(user.role || "").trim().toLowerCase() === "admin" ||
    Boolean(user.isAdmin || user.is_admin)
  );
}

function buildOwnOrdersFilter(user = {}) {
  const userId = String(user._id || user.id || "").trim();
  const email = String(user.email || "").trim().toLowerCase();
  const clauses = [];

  if (userId) {
    clauses.push({ userId });
    if (mongoose.Types.ObjectId.isValid(userId)) {
      const oid = new mongoose.Types.ObjectId(userId);
      clauses.push({ userId: oid }, { "user._id": oid });
    }
    clauses.push({ "user._id": userId });
  }

  if (email) {
    clauses.push({ "user.email": new RegExp(`^${escapeRegex(email)}$`, "i") });
  }

  return clauses.length > 0 ? { $or: clauses } : { _id: null };
}

function isOrderOwner(order, user = {}) {
  if (!order) return false;
  const userId = String(user._id || user.id || "").trim();
  const email = String(user.email || "").trim().toLowerCase();
  const orderUserId = String(order.userId || order.user?._id || "").trim();
  const orderEmail = String(order.user?.email || "").trim().toLowerCase();

  if (userId && orderUserId && userId === orderUserId) return true;
  if (email && orderEmail && email === orderEmail) return true;
  return false;
}

function resolveOrderRecipient(order, reqUser) {
  return String(
    order?.user?.email || order?.email || reqUser?.email || ""
  )
    .trim()
    .toLowerCase();
}

async function attachOptionalUser(req, res, next) {
  if (req.user) return next();
  const authHeader = String(req.headers.authorization || "").trim();
  if (!authHeader.toLowerCase().startsWith("bearer ")) return next();
  return protect(req, res, next);
}

router.get("/", protect, async (req, res) => {
  try {
    const admin = isAdminUser(req);
    const scope = String(req.query?.scope || "").trim().toLowerCase();
    const filter =
      admin && scope !== "mine" ? {} : buildOwnOrdersFilter(req.user);

    const orders = await Order.find(filter).sort({ createdAt: -1 });
    return res.status(200).json({ success: true, orders });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/my", protect, async (req, res) => {
  try {
    const orders = await Order.find(buildOwnOrdersFilter(req.user)).sort({
      createdAt: -1,
    });
    return res.status(200).json({ success: true, orders });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/", attachOptionalUser, async (req, res) => {
  try {
    const {
      user = {},
      items,
      totalAmount,
      paymentMethod,
      paymentStatus,
    } = req.body || {};

    const resolvedEmail = String(user.email || req.user?.email || "")
      .trim()
      .toLowerCase();

    const normalizedUser = {
      ...(req.user?._id ? { _id: req.user._id } : {}),
      ...user,
      name: String(user.name || req.user?.name || "").trim(),
      email: resolvedEmail,
    };

    const newOrder = new Order({
      ...(req.user?._id ? { userId: String(req.user._id) } : {}),
      user: normalizedUser,
      items,
      totalAmount,
      paymentMethod: paymentMethod || "COD",
      paymentStatus: paymentStatus || "Pending",
      orderStatus: "Pending",
    });

    const savedOrder = await newOrder.save();

    let emailSent = false;
    let emailError = null;

    const configured =
      typeof sendOrderConfirmationEmail === "function" &&
      Boolean(isEmailConfigured());

    if (configured) {
      try {
        const orderForMail = {
          ...(typeof savedOrder.toObject === "function"
            ? savedOrder.toObject()
            : savedOrder),
          email: resolveOrderRecipient(savedOrder, req.user),
        };
        const mailResult = await sendOrderConfirmationEmail(orderForMail);
        emailSent = Boolean(mailResult?.sent ?? true);
        if (emailSent) {
          savedOrder.receiptSent = true;
          savedOrder.receiptSentAt = new Date();
          await savedOrder.save().catch(() => {});
        }
      } catch (mailErr) {
        emailError = mailErr.message || "Email service unavailable";
        console.warn(
          "[Order Email] Failed to send confirmation:",
          mailErr.message
        );
      }
    } else {
      emailError = emailLoadError || "Email service unavailable";
    }

    return res.status(201).json({
      success: true,
      emailSent,
      emailError,
      order: savedOrder,
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/:id/resend-email", protect, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid order ID" });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found" });
    }

    if (!isAdminUser(req) && !isOrderOwner(order, req.user)) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const hasFn = typeof sendOrderConfirmationEmail === "function";
    const configured = hasFn && Boolean(isEmailConfigured());

    if (!configured) {
      return res.status(503).json({
        success: false,
        message: "Email service unavailable",
        reason: emailLoadError
          ? `emailService load error: ${emailLoadError}`
          : !hasFn
          ? "sendOrderConfirmationEmail is not exported"
          : "isEmailConfigured() returned false (check SMTP_HOST / SMTP_USER / SMTP_PASS)",
      });
    }

    const recipient = resolveOrderRecipient(order, req.user);
    if (!recipient) {
      return res
        .status(400)
        .json({ success: false, message: "Order recipient email is missing" });
    }

    const orderForMail = {
      ...(typeof order.toObject === "function" ? order.toObject() : order),
      email: recipient,
    };

    const mailResult = await sendOrderConfirmationEmail(orderForMail);
    if (mailResult && mailResult.sent === false) {
      return res.status(400).json({
        success: false,
        message: mailResult.reason || "Could not send confirmation email",
      });
    }

    order.receiptSent = true;
    order.receiptSentAt = new Date();
    await order.save().catch(() => {});

    return res.status(200).json({
      success: true,
      message: "Confirmation email sent",
      recipient,
    });
  } catch (err) {
    console.error("[OrderRoutes] resend-email failed:", err);
    const statusCode = Number(err?.statusCode) || 500;
    return res.status(statusCode).json({
      success: false,
      message: err?.message || "Failed to resend confirmation email",
      code: err?.code || null,
      error: err?.message,
    });
  }
});

router.put("/:id/status", protect, adminOnly, async (req, res) => {
  try {
    const { status } = req.body || {};
    if (!status) {
      return res
        .status(400)
        .json({ success: false, message: "status is required" });
    }

    const updatedOrder = await Order.findByIdAndUpdate(
      req.params.id,
      { orderStatus: status },
      { new: true, runValidators: true }
    );

    if (!updatedOrder) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found" });
    }

    return res.status(200).json({
      success: true,
      message: "Order status updated",
      order: updatedOrder,
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.put("/:id/pack", protect, adminOnly, async (req, res) => {
  try {
    const updatedOrder = await Order.findByIdAndUpdate(
      req.params.id,
      { orderStatus: "Started Packing" },
      { new: true, runValidators: true }
    );
    if (!updatedOrder) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found" });
    }
    return res.status(200).json({ success: true, order: updatedOrder });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.put("/:id/delivery", protect, adminOnly, async (req, res) => {
  try {
    const updatedOrder = await Order.findByIdAndUpdate(
      req.params.id,
      { orderStatus: "Out for Delivery" },
      { new: true, runValidators: true }
    );
    if (!updatedOrder) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found" });
    }
    return res.status(200).json({ success: true, order: updatedOrder });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.put("/:id/complete", protect, adminOnly, async (req, res) => {
  try {
    const updatedOrder = await Order.findByIdAndUpdate(
      req.params.id,
      { orderStatus: "Delivered", paymentStatus: "Paid" },
      { new: true, runValidators: true }
    );
    if (!updatedOrder) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found" });
    }
    return res.status(200).json({ success: true, order: updatedOrder });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.put("/:id/cancel", protect, adminOnly, async (req, res) => {
  try {
    const updatedOrder = await Order.findByIdAndUpdate(
      req.params.id,
      { orderStatus: "Cancelled" },
      { new: true, runValidators: true }
    );
    if (!updatedOrder) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found" });
    }
    return res.status(200).json({ success: true, order: updatedOrder });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;