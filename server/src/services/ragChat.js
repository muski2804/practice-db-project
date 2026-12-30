const mongoose = require("mongoose");
const Message = require("../models/message");

function tryRequire(path) {
  try {
    return require(path);
  } catch {
    return null;
  }
}

const ProductMod =
  tryRequire("../models/productModel") ||
  tryRequire("../models/Product") ||
  tryRequire("../models/product");

const Product =
  ProductMod && typeof ProductMod.create === "function"
    ? ProductMod
    : ProductMod?.model || null;

const CLOTHING_SIZES = Array.isArray(ProductMod?.CLOTHING_SIZES)
  ? ProductMod.CLOTHING_SIZES
  : ["Small", "Medium", "Large", "XL", "Free size", "One Size"];

const isClothingCategory =
  typeof ProductMod?.isClothingCategory === "function"
    ? ProductMod.isClothingCategory
    : (category = "") =>
        /(cloth|apparel|fashion|shirt|jacket|hoodie|dress|wear|top|bottom)/i.test(
          String(category || "")
        );

function chunkWithOverlap(text = "", { chunkSize = 500, overlap = 75 } = {}) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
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

  const addList = (list = []) => {
    list.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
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

function buildHistoryFilter({ sessionId, userId, isAdmin, roleScope }) {
  const filter = { sessionId };

  if (roleScope === "admin" || isAdmin) {
    filter.roleScope = { $ne: "user" };
    return filter;
  }

  if (userId) {
    const idStr = String(userId).trim();
    const clauses = [{ userId: idStr }];
    if (mongoose.Types.ObjectId.isValid(idStr)) {
      clauses.push({ userId: new mongoose.Types.ObjectId(idStr) });
    }
    filter.$and = [{ $or: clauses }, { roleScope: { $ne: "admin" } }];
  } else {
    filter.roleScope = "guest";
  }

  return filter;
}

function normalizeLlmOutput(rawReply) {
  if (typeof rawReply === "string") return rawReply.trim();
  if (!rawReply || typeof rawReply !== "object") {
    return String(rawReply || "").trim();
  }
  return String(
    rawReply.answer ?? rawReply.reply ?? rawReply.text ?? rawReply.content ?? ""
  ).trim();
}

async function invokeLlm(llmFn, { systemPrompt, historyMessages, fullPrompt }) {
  if (typeof llmFn !== "function") {
    throw new Error("llmFn is not configured in ragController/aiClients.");
  }

  try {
    const res = await llmFn({
      prompt: fullPrompt,
      system: systemPrompt,
      messages: historyMessages,
    });
    const text = normalizeLlmOutput(res);
    if (text) return text;
  } catch (err) {
    const fallbackRes = await llmFn({ prompt: fullPrompt });
    const text = normalizeLlmOutput(fallbackRes);
    if (text) return text;
    throw err;
  }

  return "I couldn't generate a response right now. Please try again.";
}

function isOrderPlacementPrompt(text = "") {
  return /\b(place\s+(an?\s+)?order|create\s+(an?\s+)?order|buy\s+(a\s+|an\s+|this\s+|some\s+)?product|checkout\s+(for\s+me|now)?|submit\s+(my\s+|an?\s+)?order)\b/i.test(
    text
  );
}

function parseNumberToken(text = "") {
  const m = String(text || "")
    .trim()
    .match(/^\$?\s*(\d+(?:\.\d{1,2})?)\s*\$?$/);
  return m ? Number(m[1]) : NaN;
}

function detectAskedFields(assistantText = "") {
  const t = String(assistantText || "");
  return {
    name: /\b(product\s*name|title|name)\b/i.test(t),
    price: /\b(price|cost)\b/i.test(t),
    category: /\bcategory\b/i.test(t),
    description: /\b(description|desc)\b/i.test(t),
    stock: /\b(stock(?:\s*quantity)?|inventory|qty|quantity|units)\b/i.test(t),
  };
}

function extractProductDraftFromHistory(messages = [], latestPrompt = "") {
  const allTurns = [
    ...messages.map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content || ""),
    })),
    { role: "user", content: String(latestPrompt || "") },
  ];

  const combined = allTurns
    .map((m) => `${m.role}: ${m.content}`)
    .join("\n");

  // 1. One-line explicit command: "Add product: Name | Price: 190 | Category: Coats | Description: ... | Stock: 10"
  const pipeMatch = String(latestPrompt || "").match(
    /(?:add|create)\s+(?:a\s+|this\s+)?product\s*[:=-]\s*([^|]+)(?:\|(.*))?/i
  );

  let name = "";
  let price = NaN;
  let category = "";
  let description = "";
  let stock = NaN;

  if (pipeMatch) {
    name = (pipeMatch[1] || "").trim();
    const rest = pipeMatch[2] || "";
    const p = rest.match(/(?:price|cost)\s*[:=-]\s*\$?\s*(\d+(?:\.\d{1,2})?)/i);
    const c = rest.match(/category\s*[:=-]\s*([^|]+)/i);
    const d = rest.match(/(?:description|desc)\s*[:=-]\s*([^|]+)/i);
    const s = rest.match(/(?:stock(?:\s*quantity)?|qty|quantity)\s*[:=-]\s*(\d+)/i);
    if (p) price = Number(p[1]);
    if (c) category = c[1].trim();
    if (d) description = d[1].trim();
    if (s) stock = Number(s[1]);
  }

  // 2. Labeled fields anywhere in history or latest prompt
  if (!name) {
    const m =
      combined.match(
        /(?:^|\n)\s*[-*]?\s*(?:product\s*name|title|name)\s*[:=-]\s*([^\n|]+)/i
      ) ||
      combined.match(
        /(?:add|create)\s+(?:a\s+)?product\s+(?:called\s+|named\s+)?["']?([^"\n|]+)["']?/i
      );
    if (m) name = m[1].trim();
  }

  if (!Number.isFinite(price)) {
    const m = combined.match(
      /(?:price|cost)\s*[:=-]\s*\$?\s*(\d+(?:\.\d{1,2})?)/i
    );
    if (m) price = Number(m[1]);
  }

  if (!category) {
    const m = combined.match(
      /(?:^|\n)\s*[-*]?\s*category\s*[:=-]\s*([^\n|]+)/i
    );
    if (m) category = m[1].trim();
  }

  if (!description) {
    const m = combined.match(
      /(?:^|\n)\s*[-*]?\s*(?:description|desc)\s*[:=-]\s*([^\n|]+)/i
    );
    if (m) description = m[1].trim();
  }

  if (!Number.isFinite(stock)) {
    const m = combined.match(
      /(?:stock(?:\s+quantity)?|qty|quantity)\s*[:=-]\s*(\d+)/i
    );
    if (m) stock = Number(m[1]);
  }

  // 3. Multi-turn slot filling: walk turns in order so separate answers stick
  let pendingAsked = {
    name: false,
    price: false,
    category: false,
    description: false,
    stock: false,
  };

  for (const turn of allTurns) {
    if (turn.role === "assistant") {
      pendingAsked = detectAskedFields(turn.content);
      continue;
    }

    const txt = turn.content.trim();
    if (!txt) continue;

    // Ignore explicit save/confirm words
    if (/^(save|save it|confirm|add|add it|publish|yes|ok|okay|live|no)$/i.test(txt)) {
      continue;
    }

    const num = parseNumberToken(txt);

    if (pendingAsked.price && !pendingAsked.stock && Number.isFinite(num) && !Number.isFinite(price)) {
      price = num;
    } else if (pendingAsked.stock && !pendingAsked.price && Number.isFinite(num) && !Number.isFinite(stock)) {
      stock = num;
    } else if (pendingAsked.price && pendingAsked.stock && Number.isFinite(num)) {
      // If both were asked together, prefer price first unless price is already set
      if (!Number.isFinite(price)) price = num;
      else if (!Number.isFinite(stock)) stock = num;
    } else if (pendingAsked.category && !category && !Number.isFinite(num)) {
      category = txt;
    } else if (pendingAsked.description && !description && !Number.isFinite(num)) {
      description = txt;
    } else if (pendingAsked.name && !name && !Number.isFinite(num)) {
      name = txt;
    }
  }

  category = category || "Fashion";
  description = description || (name ? `${name} in ${category}.` : "");

  const isComplete = Boolean(
    name &&
      Number.isFinite(price) &&
      price >= 0 &&
      Number.isFinite(stock) &&
      stock >= 0
  );

  return {
    isComplete,
    isOneLineCommand: Boolean(pipeMatch),
    name,
    price,
    category,
    description,
    stock,
  };
}

function isProductCreationIntent(messages = [], latestPrompt = "", draft) {
  if (draft?.isOneLineCommand) return true;

  const combined = [
    ...messages.map((m) => `${m.role}: ${m.content || ""}`),
    `user: ${latestPrompt}`,
  ].join("\n");

  const explicitSave =
    /\b(save\s*(it|product)?|confirm\s*(add|save)?|publish\s*(product)?|add\s*(it|product)\s*now)\b/i.test(
      latestPrompt
    );

  const hasAddFlow =
    /\b(add|create|list|save)\s+(a\s+|this\s+|the\s+)?product\b|\bstock\s*quantity\b|\bentry is complete\b/i.test(
      combined
    );

  return Boolean(draft?.isComplete && (explicitSave || hasAddFlow));
}

async function createProductFromDraft(draft) {
  if (!Product) {
    throw new Error("Product model could not be loaded.");
  }

  const escapedName = String(draft.name || "").replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&"
  );

  let doc = await Product.findOne({
    name: new RegExp(`^${escapedName}$`, "i"),
    isDeleted: { $ne: true },
  });

  if (!doc) {
    doc = await Product.create({
      name: draft.name,
      price: draft.price,
      description: draft.description,
      stock: draft.stock,
      category: draft.category,
      sizes: isClothingCategory(draft.category) ? CLOTHING_SIZES : [],
      images: [],
      isDeleted: false,
    });
  }

  const id = String(doc._id);
  const actionUrl = `/admin/inventory?productId=${encodeURIComponent(id)}&view=details`;

  return {
    _id: id,
    name: doc.name,
    category: doc.category,
    price: doc.price,
    stock: doc.stock,
    actionUrl,
  };
}

async function handleChatTurn({
  sessionId,
  userId = null,
  isAdmin = false,
  roleScope = "guest",
  currentUser = null,
  userPrompt,
  embedFn,
  vectorSearchFn,
  llmFn,
  historyLimit = 12,
}) {
  const cleanSessionId = String(sessionId || "").trim();
  const prompt = String(userPrompt || "").trim();

  if (!cleanSessionId) {
    throw new Error("sessionId is required.");
  }
  if (!prompt) {
    throw new Error("userPrompt is required.");
  }

  const normalizedUserId =
    userId || currentUser?._id?.toString() || currentUser?.id?.toString() || null;
  const userEmail = String(currentUser?.email || "").trim().toLowerCase();
  const effectiveScope =
    roleScope || (normalizedUserId ? (isAdmin ? "admin" : "user") : "guest");

  const historyFilter = buildHistoryFilter({
    sessionId: cleanSessionId,
    userId: normalizedUserId,
    isAdmin,
    roleScope: effectiveScope,
  });

  const priorMessages = await Message.find(historyFilter)
    .sort({ createdAt: -1 })
    .limit(Math.max(1, Number(historyLimit) || 12))
    .lean();
  priorMessages.reverse();

  const now = Date.now();
  const baseDoc = {
    sessionId: cleanSessionId,
    userId: normalizedUserId,
    roleScope: effectiveScope,
    ...(userEmail ? { userEmail } : {}),
  };

  // 1. Hard guard: Admins cannot place customer orders
  if (isAdmin && isOrderPlacementPrompt(prompt)) {
    const refusal =
      "Admins cannot place customer orders from the AI assistant. You can check live store stats, add products directly here, or manage orders in Orders Management.";

    const savedDocs = await Message.insertMany([
      {
        ...baseDoc,
        role: "user",
        content: prompt,
        createdAt: new Date(now),
        updatedAt: new Date(now),
      },
      {
        ...baseDoc,
        role: "assistant",
        content: refusal,
        sources: [],
        createdAt: new Date(now + 1),
        updatedAt: new Date(now + 1),
      },
    ]);

    return {
      sessionId: cleanSessionId,
      answer: refusal,
      reply: refusal,
      sources: [],
      products: [],
      suggestions: [],
      chips: [],
      blocked: true,
      savedMessageIds: savedDocs.map((d) => d._id),
    };
  }

  // 2. Direct admin product creation (one-line command OR multi-turn slot filling)
  if (isAdmin) {
    const draft = extractProductDraftFromHistory(priorMessages, prompt);
    const explicitSave =
      /\b(save\s*(it|product)?|confirm\s*(add|save)?|publish\s*(product)?|add\s*(it|product)\s*now)\b/i.test(
        prompt
      );

    if (draft.isOneLineCommand && !draft.isComplete) {
      const missing = [
        !draft.name ? "name" : null,
        !Number.isFinite(draft.price) ? "price" : null,
        !Number.isFinite(draft.stock) ? "stock" : null,
      ].filter(Boolean);
      const msg = `Cannot save product yet—missing: ${missing.join(", ")}. Format: Add product: Name | Price: 190 | Category: Coats | Description: ... | Stock: 10`;

      const savedDocs = await Message.insertMany([
        { ...baseDoc, role: "user", content: prompt, createdAt: new Date(now), updatedAt: new Date(now) },
        { ...baseDoc, role: "assistant", content: msg, sources: [], createdAt: new Date(now + 1), updatedAt: new Date(now + 1) },
      ]);

      return {
        sessionId: cleanSessionId,
        answer: msg,
        reply: msg,
        sources: [],
        products: [],
        suggestions: [],
        chips: [],
        savedMessageIds: savedDocs.map((d) => d._id),
      };
    }

    if (isProductCreationIntent(priorMessages, prompt, draft)) {
      if (!Product) {
        const msg =
          "Product model could not be loaded on the server. Check services/ragChat.js.";
        return {
          sessionId: cleanSessionId,
          answer: msg,
          reply: msg,
          sources: [],
          products: [],
          suggestions: [],
          chips: [],
        };
      }

      const created = await createProductFromDraft(draft);
      console.log("[ragChat] CREATED PRODUCT IN DB:", created._id, created.name);

      const answer = [
        "Product added to NovaChic inventory:",
        `- Product Name: ${created.name}`,
        `- Price: $${created.price}`,
        `- Category: ${created.category}`,
        `- Description: ${draft.description}`,
        `- Stock Quantity: ${created.stock}`,
        `Open in Inventory: ${created.actionUrl}`,
      ].join("\n");

      const savedDocs = await Message.insertMany([
        {
          ...baseDoc,
          role: "user",
          content: prompt,
          createdAt: new Date(now),
          updatedAt: new Date(now),
        },
        {
          ...baseDoc,
          role: "assistant",
          content: answer,
          sources: ["tool:create_product"],
          createdAt: new Date(now + 1),
          updatedAt: new Date(now + 1),
        },
      ]);

      return {
        sessionId: cleanSessionId,
        answer,
        reply: answer,
        sources: ["tool:create_product"],
        createdProduct: created,
        products: [created],
        suggestions: [],
        chips: [],
        savedMessageIds: savedDocs.map((d) => d._id),
      };
    }

    if (explicitSave && !draft.isComplete) {
      const missing = [
        !draft.name ? "name" : null,
        !Number.isFinite(draft.price) ? "price" : null,
        !Number.isFinite(draft.stock) ? "stock" : null,
      ].filter(Boolean);
      const msg = `Cannot save yet—missing: ${missing.join(", ")}. Provide Name, Price, Category, Description, and Stock.`;

      const savedDocs = await Message.insertMany([
        { ...baseDoc, role: "user", content: prompt, createdAt: new Date(now), updatedAt: new Date(now) },
        { ...baseDoc, role: "assistant", content: msg, sources: [], createdAt: new Date(now + 1), updatedAt: new Date(now + 1) },
      ]);

      return {
        sessionId: cleanSessionId,
        answer: msg,
        reply: msg,
        sources: [],
        products: [],
        suggestions: [],
        chips: [],
        savedMessageIds: savedDocs.map((d) => d._id),
      };
    }
  }

  const historyMessages = priorMessages.map((m) => ({
    role: m.role === "assistant" ? "assistant" : "user",
    content: String(m.content || ""),
  }));

  const historyText = historyMessages
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n");

  let contextChunks = [];
  let sources = [];
  let products = [];

  try {
    if (typeof embedFn === "function" && typeof vectorSearchFn === "function") {
      const embedding = await embedFn(prompt);
      const hits = await vectorSearchFn({
        embedding,
        query: prompt,
        limit: 6,
        isAdmin,
      });

      if (Array.isArray(hits) && hits.length > 0) {
        const fused = fuseWithRRF(hits, [], 60, 6);
        contextChunks = fused
          .map((h) => h?.text || h?.content || h?.snippet || "")
          .filter(Boolean);

        sources = [
          ...new Set(
            fused
              .map(
                (h) =>
                  h?.source || h?.docId || (h?.name ? `product:${h.name}` : "")
              )
              .filter(Boolean)
          ),
        ];

        products = fused
          .filter((h) => h && (h._id || h.id) && h.name)
          .map((h) => {
            const id = String(h._id || h.id);
            return {
              _id: id,
              name: h.name,
              category: h.category,
              price: h.price,
              stock: h.stock,
              actionUrl: `/admin/inventory?productId=${encodeURIComponent(id)}&view=details`,
            };
          });
      }
    }
  } catch (err) {
    console.warn("[ragChat] retrieval skipped:", err?.message || err);
  }

  const graphContext = buildProductGraphContext(products);

  const systemPrompt = isAdmin
    ? "You are NovaChic's Admin AI assistant. Never offer to place customer orders. Never ask for or generate SKU, image URLs, or file uploads when adding products—only Name, Price, Category, Description, and Stock."
    : "You are NovaChic's shopping assistant. Use prior conversation turns and catalog context to help with products, sizing, orders, and checkout concisely.";

  const fullPrompt = [
    systemPrompt,
    "",
    "PRIOR CONVERSATION:",
    historyText || "None",
    "",
    "RETRIEVED CONTEXT:",
    contextChunks.length > 0
      ? contextChunks.join("\n---\n")
      : "No extra context retrieved.",
    graphContext ? `\nPRODUCT GRAPH:\n${graphContext}` : "",
    "",
    `User: ${prompt}`,
    "Assistant:",
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  const answer = await invokeLlm(llmFn, {
    systemPrompt,
    historyMessages: [...historyMessages, { role: "user", content: prompt }],
    fullPrompt,
  });

  const savedDocs = await Message.insertMany([
    {
      ...baseDoc,
      role: "user",
      content: prompt,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    },
    {
      ...baseDoc,
      role: "assistant",
      content: answer,
      sources,
      createdAt: new Date(now + 1),
      updatedAt: new Date(now + 1),
    },
  ]);

  return {
    sessionId: cleanSessionId,
    answer,
    reply: answer,
    sources,
    products,
    suggestions: [],
    chips: [],
    savedMessageIds: savedDocs.map((d) => d._id),
  };
}

module.exports = {
  chunkWithOverlap,
  fuseWithRRF,
  buildProductGraphContext,
  handleChatTurn,
};