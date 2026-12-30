const Order = require("../models/orderModel"); // adjust path if your model is named differently
const {
  isEmailConfigured,
  sendOrderConfirmationEmail,
} = require("../services/emailService"); // adjust path to match your emailService file

function resolveRecipientEmail(order, req) {
  return String(
    order?.user?.email ||
      order?.email ||
      req?.user?.email ||
      ""
  ).trim();
}

// POST /api/orders
async function createOrder(req, res) {
  try {
    const userId = req.user?._id || req.user?.id || req.body.userId;
    const {
      items = [],
      totalAmount,
      paymentMethod = "COD",
      paymentStatus = "Pending",
      shippingAddress,
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Order must contain at least one item.",
      });
    }

    const order = await Order.create({
      user: userId,
      email: req.body.email || req.user?.email,
      items,
      totalAmount: Number(totalAmount || 0),
      paymentMethod,
      paymentStatus,
      orderStatus: "Pending",
      shippingAddress: shippingAddress || {
        address: req.user?.address || "",
        city: req.user?.city || "",
      },
      receiptSent: false,
    });

    const populatedOrder = await Order.findById(order._id).populate(
      "user",
      "name email address city"
    );

    const targetOrder = populatedOrder || order;
    const recipient = resolveRecipientEmail(targetOrder, req);

    let emailSent = false;
    let emailError = null;

    if (recipient && isEmailConfigured()) {
      try {
        const info = await sendOrderConfirmationEmail({
          ...targetOrder.toObject(),
          email: recipient,
        });
        emailSent = true;
        targetOrder.receiptSent = true;
        targetOrder.receiptSentAt = new Date();
        targetOrder.receiptMessageId = info?.messageId || "";
        await targetOrder.save();
      } catch (mailErr) {
        emailError = mailErr.message || "Email service unavailable";
        console.error("[createOrder] Receipt email failed:", mailErr);
      }
    } else if (!isEmailConfigured()) {
      emailError = "Email service unavailable";
    }

    return res.status(201).json({
      success: true,
      order: targetOrder,
      emailSent,
      emailError,
    });
  } catch (err) {
    console.error("[createOrder]", err);
    return res.status(500).json({
      success: false,
      message: err.message || "Failed to place order.",
    });
  }
}

// GET /api/orders/my-orders (or GET /api/orders)
async function getMyOrders(req, res) {
  try {
    const userId = req.user?._id || req.user?.id;
    const filter = userId ? { user: userId } : {};

    const orders = await Order.find(filter)
      .populate("user", "name email address city")
      .sort({ createdAt: -1 });

    return res.json({ success: true, orders });
  } catch (err) {
    console.error("[getMyOrders]", err);
    return res.status(500).json({
      success: false,
      message: "Failed to load orders.",
    });
  }
}

// POST /api/orders/:id/resend-email
async function resendOrderEmail(req, res) {
  try {
    if (!isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        message: "Email service unavailable",
      });
    }

    const order = await Order.findById(req.params.id).populate(
      "user",
      "name email address city"
    );

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found.",
      });
    }

    const recipient = resolveRecipientEmail(order, req);
    if (!recipient) {
      return res.status(400).json({
        success: false,
        message: "Order recipient email is missing.",
      });
    }

    const info = await sendOrderConfirmationEmail({
      ...order.toObject(),
      email: recipient,
    });

    order.receiptSent = true;
    order.receiptSentAt = new Date();
    order.receiptMessageId = info?.messageId || "";
    await order.save();

    return res.json({
      success: true,
      message: `Receipt sent to ${recipient}`,
      messageId: info?.messageId,
      receiptSent: true,
    });
  } catch (err) {
    console.error("[resendOrderEmail]", err);
    const status = err.statusCode || 503;
    return res.status(status).json({
      success: false,
      message: err.message || "Email service unavailable",
    });
  }
}

module.exports = {
  createOrder,
  getMyOrders,
  resendOrderEmail,
};