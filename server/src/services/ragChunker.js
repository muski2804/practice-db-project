const Message = require("../models/message");

function chunkWithOverlap(text = "", { chunkSize = 500, overlap = 75 } = {}) {
  const clean = String(text).replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const step = Math.max(1, chunkSize - overlap);
  const chunks = [];
  for (let i = 0; i < clean.length; i += step) {
    const part = clean.slice(i, i + chunkSize).trim();
    if (part) chunks.push(part);
    if (i + chunkSize >= clean.length) break;
  }
  return chunks;
}

function fuseWithRRF(denseList = [], sparseList = [], k = 60, limit = 8) {
  const scores = new Map();
  const items = new Map();

  const addList = (list) => {
    list.forEach((item, idx) => {
      const key = String(item._id || item.docId || item.source || idx);
      items.set(key, item);
      scores.set(key, (scores.get(key) || 0) + 1 / (k + idx + 1));
    });
  };

  addList(denseList);
  addList(sparseList);

  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key, rrfScore]) => ({ ...items.get(key), rrfScore }));
}

function buildProductGraphContext(products = []) {
  if (!Array.isArray(products) || !products.length) return "";
  return products
    .slice(0, 8)
    .map((p) => {
      const edges = [
        p.category ? `CATEGORY:${p.category}` : "",
        p.color ? `COLOR:${p.color}` : "",
        p.material || p.fabric ? `MATERIAL:${p.material || p.fabric}` : "",
        `STOCK:${p.stock ?? 0}`,
      ].filter(Boolean);
      return `(${p.name || p.source}) -[${edges.join(", ")}]->`;
    })
    .join("\n");
}

async function handleChatTurn({
  sessionId,
  userId,
  isAdmin = false,
  roleScope = "guest",
  currentUser = null,
  userPrompt,
  embedFn,
  vectorSearchFn,
  llmFn,
}) {
  const prompt = String(userPrompt || "").trim();
  if (!prompt) {
    throw new Error("userPrompt is required.");
  }

  // 1. Load recent conversation history for context
  const recentMessages = await Message.find({ sessionId })
    .sort({ createdAt: -1 })
    .limit(6)
    .lean();
  recentMessages.reverse();

  const historyText = recentMessages
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n");

  // 2. Embed prompt & run vector search (safe fallback if unavailable)
  let contextChunks = [];
  let sources = [];
  let products = [];

  try {
    if (typeof embedFn === "function" && typeof vectorSearchFn === "function") {
      const embedding = await embedFn(prompt);
      const hits = await vectorSearchFn({ embedding, limit: 5 });
      if (Array.isArray(hits)) {
        const fused = fuseWithRRF(hits, []);
        contextChunks = fused
          .map((h) => h?.text || h?.content || "")
          .filter(Boolean);
        sources = fused
          .map((h) => h?.source || h?.docId || "")
          .filter(Boolean);
        products = fused.filter((h) => h?.name && h?.category);
      }
    }
  } catch (err) {
    console.warn("[ragChat] vector search skipped:", err?.message || err);
  }

  const graphContext = buildProductGraphContext(products);

  // 3. Build prompt for LLM
  const systemRole = isAdmin
    ? "You are NovaChic's Admin AI assistant. Help manage inventory, orders, and store operations concisely."
    : "You are NovaChic's shopping assistant. Help customers with products, sizing, and orders concisely.";

  const fullPrompt = `${systemRole}

CONTEXT:
${contextChunks.length > 0 ? contextChunks.join("\n---\n") : "No extra catalog context retrieved."}
${graphContext ? `\nPRODUCT GRAPH:\n${graphContext}` : ""}

RECENT CONVERSATION:
${historyText || "None"}

User: ${prompt}
Assistant:`;

  // 4. Generate reply
  const rawReply = await llmFn({ prompt: fullPrompt });
  const answer =
    typeof rawReply === "string"
      ? rawReply
      : rawReply?.text || rawReply?.answer || rawReply?.reply || String(rawReply);

  // 5. Save both messages to MongoDB
  const userEmail = String(currentUser?.email || "").trim().toLowerCase();
  await Message.insertMany([
    {
      sessionId,
      userId: userId || null,
      roleScope,
      ...(userEmail ? { userEmail } : {}),
      role: "user",
      content: prompt,
    },
    {
      sessionId,
      userId: userId || null,
      roleScope,
      ...(userEmail ? { userEmail } : {}),
      role: "assistant",
      content: answer,
    },
  ]);

  return {
    answer,
    reply: answer,
    sources,
    products,
    suggestions: [],
    chips: [],
  };
}

module.exports = {
  chunkWithOverlap,
  fuseWithRRF,
  buildProductGraphContext,
  handleChatTurn,
};