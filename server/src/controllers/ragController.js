const mongoose = require("mongoose");
const { ingestDocument } = require("../services/ragIngest");
const { handleChatTurn } = require("../services/ragChat");
const Message = require("../models/message");
const {
  embedFn,
  vectorSearchFn,
  generateChatReply,
  llmFn: rawLlmFn,
} = require("../services/aiClients");

function tryRequire(path) {
  try {
    return require(path);
  } catch {
    return null;
  }
}

const Order = tryRequire("../models/orderModel") || tryRequire("../models/order");
const User = tryRequire("../models/userModel") || tryRequire("../models/user");
const Complaint =
  tryRequire("../models/complaintModel") || tryRequire("../models/complaint");

const llmFn =
  typeof rawLlmFn === "function"
    ? rawLlmFn
    : async (input) => {
        if (typeof input === "string") {
          return generateChatReply({ prompt: input });
        }
        return generateChatReply(input || {});
      };

function escapeRegex(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildUserMessageFilter(userId) {
  const idStr = String(userId || "").trim();
  const clauses = [{ userId: idStr }];

  if (mongoose.Types.ObjectId.isValid(idStr)) {
    clauses.push({ userId: new mongoose.Types.ObjectId(idStr) });
  }

  if (idStr) {
    clauses.push({ sessionId: { $regex: `^user[_:]${escapeRegex(idStr)}` } });
  }

  return {
    $and: [{ $or: clauses }, { roleScope: { $ne: "admin" } }],
  };
}

function buildAdminMessageFilter(req) {
  if (req.historyFilter && Object.keys(req.historyFilter).length > 0) {
    return req.historyFilter;
  }

  const requestedScope = String(req.query?.scope || "mine").toLowerCase();
  const adminId = String(req.user?._id || req.user?.id || "").trim();

  if (requestedScope === "all") {
    return {};
  }

  const clauses = [];
  if (adminId) {
    clauses.push({ userId: adminId });
    if (mongoose.Types.ObjectId.isValid(adminId)) {
      clauses.push({ userId: new mongoose.Types.ObjectId(adminId) });
    }
    const safeId = escapeRegex(adminId);
    clauses.push({ sessionId: { $regex: `^admin[_:]${safeId}` } });
  }

  if (clauses.length === 0) {
    return { roleScope: "admin" };
  }

  return {
    $and: [{ roleScope: { $ne: "user" } }, { $or: clauses }],
  };
}

function cleanChipLabel(value = "") {
  return String(value)
    .replace(/^inventory:\s*/i, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isNegativeReply(text = "") {
  return /\b(no,?\s+we\s+don'?t|not\s+available|out\s+of\s+stock|don'?t\s+have|no\s+matching|none\s+found)\b/i.test(
    text
  );
}

function isAdminOrderPlacementRequest(prompt = "") {
  return /\b(place\s+(an?\s+)?order|create\s+(an?\s+)?order|buy\s+(a\s+|an\s+|this\s+|some\s+)?product|checkout\s+(for\s+me|now)?|submit\s+(my\s+|an?\s+)?order|purchase\s+(for\s+me|now))\b/i.test(
    prompt
  );
}

function filterChipsToAnswer(answerText = "", candidates = []) {
  const haystack = cleanChipLabel(answerText).toLowerCase();
  const seen = new Set();
  const kept = [];

  for (const item of candidates) {
    const raw =
      typeof item === "string"
        ? item
        : item?.name || item?.title || item?.label || item?.productName || "";
    const label = cleanChipLabel(raw);
    const key = label.toLowerCase();

    if (!label || seen.has(key)) continue;
    if (haystack.includes(key)) {
      seen.add(key);
      kept.push(label);
    }
  }

  return kept;
}

function sanitizeChatResult(result) {
  if (!result || typeof result !== "object") return result;

  const answerText = String(result.answer || result.reply || result.text || "");
  const negative = isNegativeReply(answerText);

  const rawProducts = Array.isArray(result.products) ? result.products : [];
  const haystack = cleanChipLabel(answerText).toLowerCase();
  const toolSources = Array.isArray(result.sources) ? result.sources : [];
  const createdByTool =
    toolSources.includes("tool:create_product") || Boolean(result.createdProduct);

  const filteredProducts = negative
    ? []
    : rawProducts
        .filter((p) => {
          const name = cleanChipLabel(
            p?.name || p?.title || p?.productName || ""
          );
          if (!name && !p?._id) return false;
          if (createdByTool && p?._id) return true;
          return name ? haystack.includes(name.toLowerCase()) : false;
        })
        .map((p) => {
          const id = p?._id ? String(p._id) : "";
          const name = cleanChipLabel(
            p?.name || p?.title || p?.productName || "Product"
          );
          return {
            ...p,
            _id: id || undefined,
            name,
            actionUrl: id
              ? `/admin/inventory?productId=${encodeURIComponent(id)}&view=details`
              : p?.actionUrl || "/admin/inventory",
          };
        });

  const candidatePool = [
    ...(Array.isArray(result.suggestions) ? result.suggestions : []),
    ...(Array.isArray(result.chips) ? result.chips : []),
    ...(Array.isArray(result.inventory) ? result.inventory : []),
    ...filteredProducts.map((p) => p?.name || p?.title || p?.productName || ""),
  ];

  const filteredSuggestions = negative
    ? []
    : filterChipsToAnswer(answerText, candidatePool);

  const filteredSources = negative
    ? []
    : toolSources.filter((src) => {
        const s = String(src || "");
        if (!s.toLowerCase().startsWith("product:")) return true;
        if (createdByTool) return true;
        const prodName = cleanChipLabel(s.replace(/^product:/i, ""));
        return prodName && haystack.includes(prodName.toLowerCase());
      });

  return {
    ...result,
    answer: answerText,
    reply: answerText,
    products: filteredProducts,
    sources: filteredSources,
    suggestions: filteredSuggestions,
    chips: filteredSuggestions,
  };
}

function isAnalyticsQuestion(prompt) {
  return /\b(how many|total|count|pending orders?|orders? (status|count|have|placed)|registered customers?|customers? (count|registered|most|top)|top customers?|most orders?|complaints?|tickets?|support)\b/i.test(
    prompt
  );
}

async function getLiveStoreStats() {
  const stats = {
    totalOrders: 0,
    pendingOrders: 0,
    ordersByStatus: {},
    totalCustomers: 0,
    totalComplaints: 0,
    pendingComplaints: 0,
    topCustomers: [],
  };

  if (Order) {
    const [total, pending, byStatus, topAgg] = await Promise.all([
      Order.countDocuments(),
      Order.countDocuments({ orderStatus: /pending/i }),
      Order.aggregate([
        {
          $group: {
            _id: {
              $ifNull: [
                "$orderStatus",
                { $ifNull: ["$status", "Unknown"] },
              ],
            },
            count: { $sum: 1 },
          },
        },
      ]),
      Order.aggregate([
        {
          $group: {
            _id: {
              $ifNull: [
                "$user.email",
                {
                  $ifNull: [
                    "$user",
                    { $ifNull: ["$userId", "$customerEmail"] },
                  ],
                },
              ],
            },
            orderCount: { $sum: 1 },
          },
        },
        { $match: { _id: { $ne: null } } },
        { $sort: { orderCount: -1 } },
        { $limit: 5 },
      ]),
    ]);

    stats.totalOrders = total;
    stats.pendingOrders = pending;
    stats.ordersByStatus = byStatus.reduce((acc, row) => {
      acc[row._id] = row.count;
      return acc;
    }, {});

    if (User && topAgg.length > 0) {
      const enriched = await Promise.all(
        topAgg.map(async (row) => {
          try {
            if (typeof row._id === "string" && row._id.includes("@")) {
              const u = await User.findOne({ email: row._id })
                .select("name email")
                .lean();
              if (u) {
                return {
                  name: u.name || "Customer",
                  email: u.email,
                  orderCount: row.orderCount,
                };
              }
            } else if (mongoose.Types.ObjectId.isValid(String(row._id || ""))) {
              const u = await User.findById(row._id)
                .select("name email")
                .lean();
              if (u) {
                return {
                  name: u.name || "Customer",
                  email: u.email,
                  orderCount: row.orderCount,
                };
              }
            }
          } catch {
            // Fallback below
          }
          return { name: String(row._id), orderCount: row.orderCount };
        })
      );
      stats.topCustomers = enriched;
    } else {
      stats.topCustomers = topAgg.map((r) => ({
        name: String(r._id),
        orderCount: r.orderCount,
      }));
    }
  }

  if (User) {
    stats.totalCustomers = await User.countDocuments({
      role: { $ne: "admin" },
    });
  }

  if (Complaint) {
    const [totalC, pendingC] = await Promise.all([
      Complaint.countDocuments(),
      Complaint.countDocuments({ status: /pending/i }),
    ]);
    stats.totalComplaints = totalC;
    stats.pendingComplaints = pendingC;
  }

  return stats;
}

async function ingestController(req, res, next) {
  try {
    const docId = String(req.body?.docId || "").trim();
    const source = String(req.body?.source || "").trim();
    const text = String(req.body?.text || "").trim();

    if (!docId || !source || !text) {
      return res
        .status(400)
        .json({ error: "docId, source, and text are required." });
    }

    const chunks = await ingestDocument({ docId, source, text, embedFn });
    return res.status(201).json({
      inserted: Array.isArray(chunks) ? chunks.length : 0,
      docId,
    });
  } catch (err) {
    console.error("[RAG] ingestController error:", err);
    return next(err);
  }
}

async function chatController(req, res, next) {
  try {
    const sessionId = String(req.body?.sessionId || "").trim();
    const prompt = String(req.body?.prompt || req.body?.message || "").trim();
    const userId =
      req.user?._id?.toString() ||
      req.user?.id?.toString() ||
      req.body?.userId ||
      null;
    const userEmail = String(req.user?.email || req.body?.userEmail || "")
      .trim()
      .toLowerCase();
    const isAdmin =
      req.ragScope?.isAdmin ??
      (String(req.user?.role || "").toLowerCase() === "admin" ||
        Boolean(req.user?.isAdmin || req.user?.is_admin));
    const roleScope =
      req.ragScope?.roleScope ||
      (userId ? (isAdmin ? "admin" : "user") : "guest");

    if (!sessionId || !prompt) {
      return res
        .status(400)
        .json({ error: "sessionId and prompt are required." });
    }

    if (isAdmin && isAdminOrderPlacementRequest(prompt)) {
      const refusal =
        "Admins cannot place customer orders from the AI assistant. You can view live store stats, add products directly here, or manage orders in Orders Management.";

      await Message.insertMany([
        {
          sessionId,
          userId,
          roleScope,
          ...(userEmail ? { userEmail } : {}),
          role: "user",
          content: prompt,
        },
        {
          sessionId,
          userId,
          roleScope,
          ...(userEmail ? { userEmail } : {}),
          role: "assistant",
          content: refusal,
        },
      ]);

      return res.json({
        answer: refusal,
        reply: refusal,
        sources: [],
        products: [],
        suggestions: [],
        chips: [],
        blocked: true,
      });
    }

    if (isAdmin && isAnalyticsQuestion(prompt)) {
      const recentMessages = await Message.find({
        sessionId,
        ...buildAdminMessageFilter(req),
      })
        .sort({ createdAt: -1 })
        .limit(4)
        .lean();
      recentMessages.reverse();

      const formattedHistory = recentMessages
        .map(
          (m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`
        )
        .join("\n");

      const stats = await getLiveStoreStats();

      const analyticsPrompt = `You are NovaChic's assistant. Answer the user's question directly and concisely using ONLY the LIVE STORE STATS below and the recent conversation context. Do not mention missing data for fields that are present here.

RECENT CONVERSATION:
${formattedHistory || "None"}

LIVE STORE STATS (directly from MongoDB):
- Total orders: ${stats.totalOrders}
- Pending orders: ${stats.pendingOrders}
- Orders by status: ${JSON.stringify(stats.ordersByStatus)}
- Registered customers: ${stats.totalCustomers}
- Total complaints received: ${stats.totalComplaints}
- Pending complaints: ${stats.pendingComplaints}
- Top customers by order count: ${JSON.stringify(stats.topCustomers)}

User Question: ${prompt}`;

      const rawReply = await llmFn({ prompt: analyticsPrompt });
      const answer =
        typeof rawReply === "string"
          ? rawReply
          : rawReply?.text ||
            rawReply?.answer ||
            rawReply?.reply ||
            String(rawReply);

      await Message.insertMany([
        {
          sessionId,
          userId,
          roleScope,
          ...(userEmail ? { userEmail } : {}),
          role: "user",
          content: prompt,
        },
        {
          sessionId,
          userId,
          roleScope,
          ...(userEmail ? { userEmail } : {}),
          role: "assistant",
          content: answer,
        },
      ]);

      return res.json(
        sanitizeChatResult({
          answer,
          reply: answer,
          sources: [],
          products: [],
          suggestions: [],
          chips: [],
          mode: "live-mongo-stats",
        })
      );
    }

    const result = await handleChatTurn({
      sessionId,
      userId,
      isAdmin,
      roleScope,
      currentUser: req.user || null,
      userPrompt: prompt,
      embedFn,
      vectorSearchFn,
      llmFn,
    });

    return res.json(sanitizeChatResult(result));
  } catch (err) {
    console.error("[RAG] chatController error:", err);
    return next(err);
  }
}

async function getMyChatSessionsController(req, res, next) {
  try {
    const userId = (req.user?._id || req.user?.id)?.toString();
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const sessions = await Message.aggregate([
      { $match: buildUserMessageFilter(userId) },
      { $sort: { createdAt: 1 } },
      {
        $group: {
          _id: "$sessionId",
          userId: { $first: "$userId" },
          roleScope: { $first: "$roleScope" },
          title: {
            $first: {
              $cond: [{ $eq: ["$role", "user"] }, "$content", "New Chat"],
            },
          },
          lastMessage: { $last: "$content" },
          lastMessageAt: { $last: "$createdAt" },
          messageCount: { $sum: 1 },
        },
      },
      { $sort: { lastMessageAt: -1 } },
      { $limit: 50 },
    ]);

    return res.json({ sessions });
  } catch (err) {
    console.error("[RAG] getMyChatSessionsController error:", err);
    return next(err);
  }
}

async function getMyChatSessionMessagesController(req, res, next) {
  try {
    const userId = (req.user?._id || req.user?.id)?.toString();
    const sessionId = String(req.params.sessionId || "").trim();

    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    if (!sessionId) {
      return res.status(400).json({ error: "sessionId is required." });
    }

    const messages = await Message.find({
      sessionId,
      ...buildUserMessageFilter(userId),
    })
      .sort({ createdAt: 1 })
      .lean();

    return res.json({ sessionId, messages });
  } catch (err) {
    console.error("[RAG] getMyChatSessionMessagesController error:", err);
    return next(err);
  }
}

async function getChatSessionsController(req, res, next) {
  try {
    const adminFilter = buildAdminMessageFilter(req);

    const pipeline = [];
    if (Object.keys(adminFilter).length > 0) {
      pipeline.push({ $match: adminFilter });
    }
    pipeline.push(
      { $sort: { createdAt: 1 } },
      {
        $group: {
          _id: "$sessionId",
          userId: { $first: "$userId" },
          roleScope: { $first: "$roleScope" },
          title: {
            $first: {
              $cond: [{ $eq: ["$role", "user"] }, "$content", "New Chat"],
            },
          },
          lastMessage: { $last: "$content" },
          lastMessageAt: { $last: "$createdAt" },
          messageCount: { $sum: 1 },
        },
      },
      { $sort: { lastMessageAt: -1 } },
      { $limit: 100 }
    );

    const sessions = await Message.aggregate(pipeline);

    return res.json({ sessions });
  } catch (err) {
    console.error("[RAG] getChatSessionsController error:", err);
    return next(err);
  }
}

async function getChatSessionMessagesController(req, res, next) {
  try {
    const sessionId = String(req.params.sessionId || "").trim();
    if (!sessionId) {
      return res.status(400).json({ error: "sessionId is required." });
    }

    const adminFilter = buildAdminMessageFilter(req);
    const messages = await Message.find({
      sessionId,
      ...adminFilter,
    })
      .sort({ createdAt: 1 })
      .lean();

    return res.json({ sessionId, messages });
  } catch (err) {
    console.error("[RAG] getChatSessionMessagesController error:", err);
    return next(err);
  }
}

module.exports = {
  ingestController,
  chatController,
  getMyChatSessionsController,
  getMyChatSessionMessagesController,
  getChatSessionsController,
  getChatSessionMessagesController,
};