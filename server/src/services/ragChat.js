const mongoose = require("mongoose");
const Message = require("../models/message");
const { fuseWithRRF, buildProductGraphContext, chunkWithOverlap } = require("./ragChunker");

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

const productRagService = tryRequire("./productRagService") || {};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function escapeRegex(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

async function invokeLlm(llmFn, { systemPrompt, messages, matches }) {
  if (typeof llmFn !== "function") {
    throw new Error("llmFn is not configured in ragController/aiClients.");
  }

  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  try {
    const res = await llmFn({
      system: systemPrompt,
      messages,
      prompt: lastUser?.content || "",
      rawQuery: lastUser?.content || "",
      matches,
    });
    const text = normalizeLlmOutput(res);
    if (text) return text;
  } catch (err) {
    console.error("[ragChat] LLM call failed:", err?.message || err);
  }

  return "I couldn't generate a response right now. Please try again.";
}

function claimsProductWrite(text = "") {
  return /\b(product|item|it)\b[^.\n]{0,60}\b(has been|have been|was|is now|successfully)\s+(added|created|saved|inserted|listed|updated)\b|\b(i(?:'ve| have)?|i've)\s+(successfully\s+)?(added|created|saved|inserted|listed)\b/i.test(
    String(text || "")
  );
}

function isOrderPlacementPrompt(text = "") {
  return /\b(place\s+(an?\s+)?order|create\s+(an?\s+)?order|buy\s+(a\s+|an\s+|this\s+|some\s+)?product|checkout\s+(for\s+me|now)?|submit\s+(my\s+|an?\s+)?order)\b/i.test(
    text
  );
}

async function saveTurn(baseDoc, now, prompt, assistant) {
  return Message.insertMany([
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
      content: assistant.content,
      sources: assistant.sources || [],
      ...(assistant.productDraft ? { productDraft: assistant.productDraft } : {}),
      createdAt: new Date(now + 1),
      updatedAt: new Date(now + 1),
    },
  ]);
}

// ---------------------------------------------------------------------------
// Admin: add a product from chat
//
// The draft being filled is stored on the assistant message that asked for the
// next field (Message.productDraft). Each turn reads it from the latest
// assistant message only, so values never leak in from older conversations or
// from a product that was already created earlier in the same chat.
// ---------------------------------------------------------------------------

const FLOW_SOURCE = "tool:product_flow";
const CREATED_SOURCE = "tool:create_product";
const ENDED_SOURCE = "tool:product_flow_end";

const FIELD_ORDER = ["name", "price", "category", "description", "stock"];
const OPTIONAL_FIELDS = new Set(["category", "description"]);
const FIELD_LABELS = {
  name: "product name",
  price: "price",
  category: "category",
  description: "description",
  stock: "stock quantity",
};
const FIELD_EXAMPLES = {
  name: "e.g. Classic Wool Coat",
  price: "a number, e.g. 190",
  category: "e.g. Coats, Shirts, Accessories — or say skip",
  description: "one or two lines — or say skip",
  stock: "a whole number, e.g. 10",
};

// "name: X", "Price = 190", "Stock - 10", "price 25", "stock 5" … the value
// runs until the next label. Numeric fields may skip the separator.
const LABEL_RX =
  /(?:^|[\s|,;])(?:(product\s*name|name|title|category|description|desc)(?:\s*[:=]\s*|\s+-\s+)|(price|cost|stock\s*quantity|stock|qty|quantity)(?:\s*[:=]\s*|\s+-\s+|\s+(?=(?:\$|rs\.?\s*)?\d)))/gi;
const LABEL_TO_FIELD = {
  "product name": "name",
  name: "name",
  title: "name",
  price: "price",
  cost: "price",
  category: "category",
  description: "description",
  desc: "description",
  "stock quantity": "stock",
  stock: "stock",
  qty: "stock",
  quantity: "stock",
};

// "add a new product", "create product", "new item: …", "add X to inventory",
// and Roman Urdu such as "product add karo" / "naya product bana do".
const START_INTENT_RXS = [
  /\b(add|create|insert|list|upload|new|register|save)\s+(?:a\s+|an\s+|new\s+|the\s+|this\s+|one\s+|another\s+)*(product|item|listing)s?\b/i,
  /\b(add|put|insert|save)\b.{1,80}\b(to|in|into)\s+(?:the\s+)?(inventory|catalog(?:ue)?|store|shop|db|database)\b/i,
  /\b(?:naya|nai|new|ek|aik|1)?\s*(product|item)\s+(add|create|insert|save|bana|banao|banado|bana\s+do|daal|dalo|daal\s+do|shamil)\b/i,
];

function isProductCreationPrompt(text = "") {
  const t = String(text || "");
  return START_INTENT_RXS.some((rx) => rx.test(t));
}

function cleanValue(value = "") {
  return String(value || "")
    .replace(/^[\s"'`*]+|[\s"'`*|,;.]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractLabeledFields(text = "") {
  const src = String(text || "");
  const found = {};
  const labels = [];
  LABEL_RX.lastIndex = 0;
  let m;
  while ((m = LABEL_RX.exec(src))) {
    labels.push({
      field: LABEL_TO_FIELD[(m[1] || m[2]).toLowerCase().replace(/\s+/g, " ")],
      labelStart: m.index,
      valueStart: m.index + m[0].length,
    });
  }

  labels.forEach((l, i) => {
    const end = i + 1 < labels.length ? labels[i + 1].labelStart : src.length;
    const value = cleanValue(src.slice(l.valueStart, end));
    if (l.field && value && found[l.field] === undefined) found[l.field] = value;
  });

  // "Add product: Blue Coat | Price: 190" / "add a product called Blue Coat"
  if (found.name === undefined) {
    const header = src.match(
      /(?:\b(?:add|create|insert|list|new)\s+(?:a\s+|an\s+|new\s+|the\s+|this\s+)*(?:product|item)|\b(?:product|item)\s+(?:add|create|bana|banao|bana\s+do|daal\s+do|dalo)(?:\s+(?:karo|kro|kar\s+do|krdo|do))?)\s*(?:[:=]|\s-\s|\s+(?:called|named|titled)\s+)\s*/i
    );
    const plainHeader = header
      ? null
      : labels.length &&
        src.match(/\b(?:add|create|insert|new)\s+(?:a\s+|an\s+|new\s+|the\s+)*(?:product|item)\s+(?=\S)/i);
    const match = header || plainHeader;
    if (match) {
      const start = match.index + match[0].length;
      const nextLabel = labels.find((l) => l.labelStart >= start);
      const end = Math.min(
        nextLabel ? nextLabel.labelStart : src.length,
        ...["|", "\n"].map((sep) => {
          const idx = src.indexOf(sep, start);
          return idx === -1 ? src.length : idx;
        })
      );
      const value = cleanValue(src.slice(start, end));
      if (value) found.name = value;
    }
  }

  return found;
}

// Values separated by "|" with no labels, in the order name, price, category,
// description, stock. Returns null when the text is not in that shape.
function extractPositionalFields(text = "", startField = "name") {
  const src = String(text || "");
  if (!src.includes("|")) return null;
  LABEL_RX.lastIndex = 0;
  if (LABEL_RX.test(src)) {
    LABEL_RX.lastIndex = 0;
    return null;
  }
  LABEL_RX.lastIndex = 0;

  // Drop a leading command such as "Add product:" or "product add karo:".
  const body = src.replace(
    /^\s*(?:(?:please\s+)?(?:add|create|insert|new)\s+(?:a\s+|an\s+|new\s+|the\s+)*(?:product|item)|(?:naya\s+|new\s+|ek\s+|aik\s+)?(?:product|item)\s+(?:add|create|bana|banao|bana\s+do)(?:\s+(?:karo|kro|kar\s+do|krdo|do))?)\s*(?:[:=-]\s*)?/i,
    ""
  );
  let parts = body.split("|").map((p) => cleanValue(p));
  if (parts.filter(Boolean).length < 2) return null;

  // Four or more values is a whole product, so it starts at the name even if
  // we were in the middle of asking for another field.
  const start = parts.length >= 4 || !FIELD_ORDER.includes(startField) ? "name" : startField;
  const fields = FIELD_ORDER.slice(FIELD_ORDER.indexOf(start));

  // Extra "|" inside the description: keep the last values for later fields.
  const di = fields.indexOf("description");
  if (parts.length > fields.length && di >= 0) {
    const extra = parts.length - fields.length;
    parts = [
      ...parts.slice(0, di),
      parts.slice(di, di + extra + 1).join(" | "),
      ...parts.slice(di + extra + 1),
    ];
  }

  const found = {};
  fields.forEach((field, i) => {
    if (parts[i]) found[field] = parts[i];
  });
  return Object.keys(found).length ? found : null;
}

// "Name | 100 | Category | Description | 5" sent on its own: a whole product.
function looksLikeProductLine(text = "") {
  const f = extractPositionalFields(text, "name");
  return Boolean(
    f && f.name && f.stock &&
    Number.isFinite(parseAmount(f.price)) &&
    Number.isFinite(parseAmount(f.stock, { integer: true }))
  );
}

function parseAmount(value, { integer = false } = {}) {
  const m = String(value ?? "").replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!m) return NaN;
  const n = Number(m[0]);
  if (!Number.isFinite(n) || n < 0) return NaN;
  if (integer && !Number.isInteger(n)) return NaN;
  return n;
}

function applyField(draft, field, rawValue, errors) {
  const value = cleanValue(rawValue);
  if (field === "price") {
    const n = parseAmount(value);
    if (Number.isFinite(n)) draft.price = Math.round(n * 100) / 100;
    else errors.push(`"${value}" is not a valid price — use a number like 190.`);
    return;
  }
  if (field === "stock") {
    const n = parseAmount(value, { integer: true });
    if (Number.isFinite(n)) draft.stock = n;
    else errors.push(`"${value}" is not a valid stock quantity — use a whole number like 10.`);
    return;
  }
  if (OPTIONAL_FIELDS.has(field) && /^(skip|none|no|n\/a|-)$/i.test(value)) {
    draft.skipped = [...new Set([...(draft.skipped || []), field])];
    return;
  }
  if (value) draft[field] = value;
}

function isFieldResolved(draft, field) {
  if (field === "price" || field === "stock") return Number.isFinite(draft[field]);
  if (OPTIONAL_FIELDS.has(field)) {
    return Boolean(draft[field]) || (draft.skipped || []).includes(field);
  }
  return Boolean(draft[field]);
}

function describeDraft(draft) {
  const lines = [];
  if (draft.name) lines.push(`- Product Name: ${draft.name}`);
  if (Number.isFinite(draft.price)) lines.push(`- Price: $${draft.price}`);
  if (draft.category) lines.push(`- Category: ${draft.category}`);
  if (draft.description) lines.push(`- Description: ${draft.description}`);
  if (Number.isFinite(draft.stock)) lines.push(`- Stock Quantity: ${draft.stock}`);
  return lines.join("\n");
}

async function createProductFromDraft(draft) {
  if (!Product) {
    throw new Error("Product model could not be loaded.");
  }

  const category = draft.category || "Fashion";
  const description = draft.description || `${draft.name} in ${category}.`;

  const existing = await Product.findOne({
    name: new RegExp(`^${escapeRegex(draft.name)}$`, "i"),
    isDeleted: { $ne: true },
  }).lean();

  if (existing) {
    return { created: false, product: existing };
  }

  const doc = await Product.create({
    name: draft.name,
    price: draft.price,
    description,
    stock: draft.stock,
    category,
    sizes: isClothingCategory(category) ? [...CLOTHING_SIZES] : [],
    images: [],
    isDeleted: false,
  });

  if (typeof productRagService.syncProductToRag === "function") {
    try {
      await productRagService.syncProductToRag(doc.toObject());
    } catch (err) {
      console.error("[ragChat] RAG sync failed for chat-created product:", err.message);
    }
  }

  return { created: true, product: doc.toObject() };
}

function toProductChip(p, isAdmin) {
  const id = String(p._id);
  return {
    _id: id,
    name: p.name,
    category: p.category,
    price: p.price,
    stock: p.stock,
    actionUrl: isAdmin
      ? `/admin/inventory?productId=${encodeURIComponent(id)}&view=details`
      : `/product/${encodeURIComponent(id)}`,
  };
}

/**
 * Returns null when this turn has nothing to do with adding a product.
 * Otherwise returns { content, sources, productDraft?, products, createdProduct? }.
 */
async function runAdminProductFlow({ prompt, priorMessages }) {
  const lastAssistant = [...priorMessages].reverse().find((m) => m.role === "assistant");
  const activeDraft =
    lastAssistant &&
    Array.isArray(lastAssistant.sources) &&
    lastAssistant.sources.includes(FLOW_SOURCE) &&
    lastAssistant.productDraft &&
    typeof lastAssistant.productDraft === "object"
      ? lastAssistant.productDraft
      : null;

  const startsNew =
    isProductCreationPrompt(prompt) || (!activeDraft && looksLikeProductLine(prompt));
  if (!activeDraft && !startsNew) return null;

  if (activeDraft && /^\s*(cancel|stop|abort|exit|never\s*mind)\b/i.test(prompt)) {
    return {
      content: "Okay, I cancelled adding that product. Nothing was saved.",
      sources: [ENDED_SOURCE],
      products: [],
    };
  }

  // An explicit "add product …" always starts a fresh draft.
  const draft = startsNew
    ? { skipped: [] }
    : { ...activeDraft, skipped: [...(activeDraft.skipped || [])] };
  const asked = startsNew ? null : activeDraft.asked || null;
  delete draft.asked;

  const errors = [];
  // "Knitted Cardigan | 100$ | Shirt | Soft knit | 5" (no labels) is read by
  // position; labeled input ("Price: 100") is read by label.
  const labeled =
    extractPositionalFields(prompt, startsNew ? "name" : asked) ||
    extractLabeledFields(prompt);
  const labeledKeys = Object.keys(labeled);

  for (const field of labeledKeys) applyField(draft, field, labeled[field], errors);

  // A bare answer ("190", "Blue Coat", "skip") fills the field we just asked for.
  if (!labeledKeys.length && asked && !startsNew) {
    applyField(draft, asked, prompt, errors);
  }

  if (!Product) {
    return {
      content: "Product model could not be loaded on the server, so the product cannot be saved.",
      sources: [ENDED_SOURCE],
      products: [],
    };
  }

  const requiredDone = ["name", "price", "stock"].every((f) => isFieldResolved(draft, f));
  // A one-message command with name, price and stock is saved straight away
  // (category/description get defaults). Otherwise we walk through every field.
  const oneShot = startsNew && ["name", "price", "stock"].every((f) => labeledKeys.includes(f));
  const allDone = FIELD_ORDER.every((f) => isFieldResolved(draft, f));

  if (!errors.length && requiredDone && (oneShot || allDone)) {
    const { created, product } = await createProductFromDraft(draft);
    const chip = toProductChip(product, true);

    if (!created) {
      return {
        content: `A product named "${product.name}" already exists in the catalog, so no duplicate was created.\nOpen in Inventory: ${chip.actionUrl}`,
        sources: [ENDED_SOURCE],
        products: [chip],
      };
    }

    console.log("[ragChat] Created product from admin chat:", chip._id, chip.name);
    return {
      content: [
        "Product added to NovaChic inventory:",
        `- Product Name: ${product.name}`,
        `- Price: $${product.price}`,
        `- Category: ${product.category}`,
        `- Description: ${product.description}`,
        `- Stock Quantity: ${product.stock}`,
        `Open in Inventory: ${chip.actionUrl}`,
      ].join("\n"),
      sources: [CREATED_SOURCE],
      products: [chip],
      createdProduct: chip,
    };
  }

  const nextField = FIELD_ORDER.find((f) => !isFieldResolved(draft, f));
  const summary = describeDraft(draft);
  const parts = [];
  if (startsNew && !labeledKeys.length) parts.push("Sure, let's add a new product.");
  if (errors.length) parts.push(errors.join("\n"));
  if (summary) parts.push(`So far:\n${summary}`);
  parts.push(
    `Please send the ${FIELD_LABELS[nextField]} (${FIELD_EXAMPLES[nextField]}).`,
    "Tip: you can send everything in one line, in this order — Name | Price | Category | Description | Stock (e.g. Knitted Cardigan | 100 | Shirts | Soft knit | 5). Say cancel to stop."
  );

  return {
    content: parts.join("\n\n"),
    sources: [FLOW_SOURCE],
    productDraft: { ...draft, asked: nextField },
    products: [],
  };
}

// ---------------------------------------------------------------------------
// Retrieval
// ---------------------------------------------------------------------------

async function retrieveContext({ prompt, embedFn, vectorSearchFn, isAdmin, limit = 6 }) {
  const empty = { hits: [], contextChunks: [], sources: [], products: [] };
  if (typeof vectorSearchFn !== "function") return empty;

  let embedding = [];
  if (typeof embedFn === "function") {
    try {
      embedding = (await embedFn(prompt)) || [];
    } catch (err) {
      console.warn("[ragChat] embedding skipped:", err?.message || err);
    }
  }

  // vectorSearchFn(queryVector, { limit, queryText }) runs dense + keyword
  // search and fuses both with RRF. With no vector it is keyword-only.
  const hits = await vectorSearchFn(embedding, { limit, queryText: prompt });
  if (!Array.isArray(hits) || hits.length === 0) return empty;

  const contextChunks = hits.map((h) => h?.text || h?.content || "").filter(Boolean);
  const sources = [...new Set(hits.map((h) => h?.source || h?.docId || "").filter(Boolean))];

  // Product chunks carry the product id as docId: load live price/stock from
  // MongoDB (and drop deleted products) rather than trusting the chunk text.
  const productIds = [
    ...new Set(
      hits
        .map((h) => String(h?.docId || "").replace(/^product_/, ""))
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
    ),
  ];

  let products = [];
  if (Product && productIds.length) {
    const docs = await Product.find({ _id: { $in: productIds }, isDeleted: { $ne: true } })
      .select("name category price stock sizes description")
      .lean();
    const byId = new Map(docs.map((d) => [String(d._id), d]));
    products = productIds.map((id) => byId.get(id)).filter(Boolean);
  }

  return {
    hits,
    contextChunks,
    sources,
    products: products.map((p) => ({ ...toProductChip(p, isAdmin), sizes: p.sizes || [] })),
  };
}

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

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
  adminAnalyticsFn = null,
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

  const priorMessages = await Message.find(
    buildHistoryFilter({
      sessionId: cleanSessionId,
      userId: normalizedUserId,
      isAdmin,
      roleScope: effectiveScope,
    })
  )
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

  const reply = async (assistant, extra = {}) => {
    const savedDocs = await saveTurn(baseDoc, now, prompt, assistant);
    return {
      sessionId: cleanSessionId,
      answer: assistant.content,
      reply: assistant.content,
      sources: (assistant.sources || []).filter((s) => !String(s).startsWith("tool:product_flow")),
      products: assistant.products || [],
      suggestions: [],
      chips: [],
      savedMessageIds: savedDocs.map((d) => d._id),
      ...extra,
    };
  };

  try {
    return await answerTurn();
  } catch (err) {
    // Never lose the user's message: save the turn with an apology instead of
    // failing the whole request (which used to leave nothing in history).
    console.error("[ragChat] turn failed:", err?.message || err);
    return reply({
      content: "Sorry, something went wrong while answering. Please try again.",
      sources: [],
    }, { failed: true });
  }

  async function answerTurn() {
    if (isAdmin) {
      // 1. Add-product flow (checked first so answers such as a description that
      //    happens to contain "total" are not hijacked by the analytics shortcut).
      const flow = await runAdminProductFlow({ prompt, priorMessages });
      if (flow) {
        return reply(flow, flow.createdProduct ? { createdProduct: flow.createdProduct } : {});
      }

      // 2. Admins cannot place customer orders.
      if (isOrderPlacementPrompt(prompt)) {
        return reply(
          {
            content:
              "Admins cannot place customer orders from the AI assistant. You can check live store stats, add products directly here, or manage orders in Orders Management.",
            sources: [],
          },
          { blocked: true }
        );
      }

      // 3. Live store statistics straight from MongoDB.
      if (typeof adminAnalyticsFn === "function") {
        const historyText = priorMessages
          .slice(-4)
          .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
          .join("\n");
        const analyticsAnswer = await adminAnalyticsFn(prompt, historyText);
        if (analyticsAnswer) {
          return reply({ content: analyticsAnswer, sources: [] }, { mode: "live-mongo-stats" });
        }
      }
    }

    // 4. Regular RAG answer.
    let retrieved = { hits: [], contextChunks: [], sources: [], products: [] };
    try {
      retrieved = await retrieveContext({ prompt, embedFn, vectorSearchFn, isAdmin });
    } catch (err) {
      console.warn("[ragChat] retrieval skipped:", err?.message || err);
    }

    const graphContext = buildProductGraphContext(retrieved.products);
    const liveProducts = retrieved.products
      .map(
        (p) =>
          `- ${p.name} | Category: ${p.category || "Fashion"} | Price: $${p.price} | Stock: ${p.stock ?? 0}${
            p.sizes?.length ? ` | Sizes: ${p.sizes.join(", ")}` : ""
          }`
      )
      .join("\n");

    const roleInstructions = isAdmin
      ? "You are NovaChic's Admin AI assistant. Help with inventory, products and store operations. Never offer to place customer orders. You cannot create, edit, save or delete products yourself, so never say a product was added, created, saved or updated. If the admin wants to add a product, tell them to send: Add product: Name | Price: 190 | Category: Coats | Description: ... | Stock: 10."
      : "You are NovaChic's shopping assistant. Help customers with products, sizing, orders and checkout.";

    const systemPrompt = [
      roleInstructions,
      "Answer concisely. Use the catalog context below for product facts (names, prices, stock, sizes) and never invent products, prices or stock that are not in it. If nothing relevant is in the context, say so and suggest a different search.",
      "",
      "LIVE PRODUCT DATA (from MongoDB):",
      liveProducts || "None matched this question.",
      "",
      "RETRIEVED CONTEXT:",
      retrieved.contextChunks.length ? retrieved.contextChunks.join("\n---\n") : "No extra context retrieved.",
      graphContext ? `\nPRODUCT GRAPH:\n${graphContext}` : "",
    ].join("\n");

    const historyMessages = priorMessages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, content: String(m.content || "") }));

    let answer = await invokeLlm(llmFn, {
      systemPrompt,
      messages: [...historyMessages, { role: "user", content: prompt }],
      matches: retrieved.hits,
    });

    // Only runAdminProductFlow writes products. If the model still claims it
    // saved one, replace the claim so the admin is not told about a product
    // that does not exist in MongoDB.
    if (isAdmin && claimsProductWrite(answer)) {
      answer = [
        "I have not saved any product: products are only created when you send the details in this format.",
        "Add product: Name | Price: 190 | Category: Coats | Description: ... | Stock: 10",
        'Or type "add a new product" and I will ask for each field.',
      ].join("\n");
    }

    return reply({ content: answer, sources: retrieved.sources, products: retrieved.products });
  }
}

module.exports = {
  chunkWithOverlap,
  fuseWithRRF,
  buildProductGraphContext,
  handleChatTurn,
  // exported for tests / reuse
  extractLabeledFields,
  extractPositionalFields,
  isProductCreationPrompt,
  claimsProductWrite,
  runAdminProductFlow,
};
