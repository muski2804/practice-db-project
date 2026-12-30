const Chunk = require("../models/chunk");
const { fuseWithRRF, buildProductGraphContext } = require("./ragChunker");

let Product = null;
try {
  Product = require("../models/productModel");
} catch (_) {
  try {
    Product = require("../models/Product");
  } catch (_) {}
}

if (!Product) {
  console.warn("[RAG] Warning: Product model not found (checked productModel and Product).");
}

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const GEMINI_OPENAI_URL =
  "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const SIMILARITY_THRESHOLD = Number(process.env.RAG_SIMILARITY_THRESHOLD ?? 0.25);

const EMBED_CACHE_TTL_MS = 30 * 60 * 1000;
const EMBED_DAILY_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const EMBED_RATE_COOLDOWN_MS = 60 * 1000; // shorter cooldown so transient 429s recover quickly
const embedCache = new Map();
let embedCooldownUntil = 0;
let lastEmbedCooldownLogAt = 0;

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "want", "need", "show",
  "give", "about", "from", "have", "are", "is", "in", "on", "of", "to",
  "me", "my", "stuff", "thing", "things", "please", "can", "you", "i",
]);

function escapeRegex(str = "") {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractKeywords(queryText = "") {
  const raw = String(queryText)
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  const expanded = new Set(raw);
  for (const term of raw) {
    if (term.length > 3 && term.endsWith("s")) {
      expanded.add(term.slice(0, -1));
    }
  }
  return [...expanded].slice(0, 8);
}

function scoreText(text = "", terms = []) {
  const hay = String(text).toLowerCase();
  let score = 0;
  for (const term of terms) {
    if (hay.includes(term)) score += term.length >= 4 ? 2 : 1;
  }
  return score;
}

function extractRawQuestion(text = "") {
  const str = String(text || "").trim();
  const match = str.match(/CURRENT QUESTION:\s*([\s\S]*)$/i);
  return (match ? match[1] : str).trim();
}

function resolvePrompt(prompt, messages) {
  const direct = String(prompt || "").trim();
  if (direct) return direct;
  if (Array.isArray(messages)) {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]?.role === "user" && String(messages[i]?.content || "").trim()) {
        return String(messages[i].content).trim();
      }
    }
  }
  return "your request";
}

function isGeminiKey(key = "") {
  return String(key || "").trim().startsWith("AIza");
}

function resolveProviderConfig() {
  const preferredProvider = (process.env.LLM_PROVIDER || "").trim().toLowerCase();
  const openRouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
  const explicitKey = (process.env.LLM_API_KEY || openRouterKey).trim();
  const geminiKey = (process.env.GEMINI_API_KEY || process.env.GEMINI_SECRET_KEY || "").trim();

  const geminiBaseUrl = (process.env.GEMINI_OPENAI_BASE_URL || GEMINI_OPENAI_URL).trim();
  const geminiModel = (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();

  if (preferredProvider === "gemini" && geminiKey) {
    return {
      provider: "gemini",
      apiKey: geminiKey,
      baseUrl: geminiBaseUrl,
      model: (process.env.LLM_MODEL || geminiModel).trim(),
      fallbackGeminiKey: "",
    };
  }

  if (explicitKey) {
    const rawBaseUrl = (process.env.LLM_BASE_URL || OPENROUTER_URL).trim();
    const isGeminiEndpoint = rawBaseUrl.includes("generativelanguage.googleapis.com");

    if (isGeminiEndpoint && !isGeminiKey(explicitKey) && geminiKey) {
      return {
        provider: "gemini",
        apiKey: geminiKey,
        baseUrl: geminiBaseUrl,
        model: geminiModel,
        fallbackGeminiKey: "",
      };
    }

    if (!isGeminiEndpoint && isGeminiKey(explicitKey) && !openRouterKey) {
      return {
        provider: "gemini",
        apiKey: explicitKey,
        baseUrl: geminiBaseUrl,
        model: geminiModel,
        fallbackGeminiKey: "",
      };
    }

    const provider = isGeminiEndpoint ? "gemini" : "openrouter";
    const model = (
      process.env.LLM_MODEL ||
      (provider === "gemini" ? geminiModel : "openrouter/free")
    ).trim();

    return {
      provider,
      apiKey: explicitKey,
      baseUrl: rawBaseUrl,
      model,
      fallbackGeminiKey:
        provider !== "gemini" && geminiKey && geminiKey !== explicitKey ? geminiKey : "",
    };
  }

  if (geminiKey) {
    return {
      provider: "gemini",
      apiKey: geminiKey,
      baseUrl: geminiBaseUrl,
      model: geminiModel,
      fallbackGeminiKey: "",
    };
  }

  return {
    provider: "none",
    apiKey: "",
    baseUrl: (process.env.LLM_BASE_URL || OPENROUTER_URL).trim(),
    model: (process.env.LLM_MODEL || "openrouter/free").trim(),
    fallbackGeminiKey: "",
  };
}

function stripSourceCitations(text = "") {
  return String(text)
    .replace(/\s*\[Source\s+\d+\]/gi, "")
    .replace(/^\s*Sources?:\s*.*$/gim, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeMessagesForProvider(rawMessages = [], provider = "openrouter") {
  const list = Array.isArray(rawMessages) ? rawMessages : [];
  const normalized = [];

  for (const msg of list) {
    if (!msg || typeof msg !== "object") continue;
    const role = msg.role;
    const hasToolCalls = Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0;

    if (role === "tool") {
      normalized.push({
        role: "tool",
        tool_call_id: msg.tool_call_id,
        content: typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content ?? ""),
      });
      continue;
    }

    const content = typeof msg.content === "string" ? msg.content : String(msg.content ?? "");

    if (role === "assistant" && hasToolCalls) {
      normalized.push({
        role: "assistant",
        content: content || null,
        tool_calls: msg.tool_calls,
      });
      continue;
    }

    const prev = normalized[normalized.length - 1];
    if (
      prev &&
      prev.role === role &&
      role !== "system" &&
      !Array.isArray(prev.tool_calls) &&
      !hasToolCalls
    ) {
      prev.content = [prev.content, content].filter(Boolean).join("\n\n");
      continue;
    }

    normalized.push({ role, content });
  }

  if (provider === "gemini") {
    while (
      normalized.length > 0 &&
      normalized[normalized.length - 1].role === "assistant" &&
      !Array.isArray(normalized[normalized.length - 1].tool_calls)
    ) {
      normalized.pop();
    }
  }

  return normalized;
}

function formatFallback(matches = [], prompt = "") {
  const cleanPrompt = extractRawQuestion(prompt).toLowerCase();
  const isOrderTurn =
    /\b(order|cod|card|confirm|address|city|checkout|place)\b/.test(cleanPrompt);
  if (isOrderTurn) {
    return "I couldn't complete that step due to a temporary AI connection issue. Please try again in a moment.";
  }

  const asksForOther = /\b(other|another|more|else|alternative|options?)\b/.test(cleanPrompt);

  const uniqueNames = [];
  const seen = new Set();

  for (const m of matches || []) {
    const raw =
      m?.metadata?.name ||
      m?.name ||
      (typeof m?.source === "string" && m.source.startsWith("product:")
        ? m.source.replace(/^product:/i, "").trim()
        : "");
    const key = raw.toLowerCase();
    if (raw && !seen.has(key)) {
      seen.add(key);
      uniqueNames.push(raw);
    }
  }

  if (asksForOther) {
    return "No other options are available for that right now. You can try a different category, price range, or ask again in a moment.";
  }

  if (uniqueNames.length > 0) {
    return `Here is what I found in NovaChic: ${uniqueNames
      .slice(0, 3)
      .join(", ")}. (The AI assistant is temporarily unavailable, so this is a basic search result — please try again in a moment for a full answer.)`;
  }

  return "No other options are available right now. Please try another keyword or check back shortly.";
}

function getCachedEmbedding(key) {
  const entry = embedCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    embedCache.delete(key);
    return null;
  }
  return entry.vector;
}

function setCachedEmbedding(key, vector) {
  if (!Array.isArray(vector) || vector.length === 0) return;
  if (embedCache.size >= 500) {
    const oldestKey = embedCache.keys().next().value;
    if (oldestKey) embedCache.delete(oldestKey);
  }
  embedCache.set(key, { vector, expiresAt: Date.now() + EMBED_CACHE_TTL_MS });
}

function parseRetryDelayMs(rawText = "") {
  const match = String(rawText).match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  if (!match) return 0;
  const sec = Number(match[1]);
  return Number.isFinite(sec) && sec > 0 ? Math.min(sec * 1000, EMBED_DAILY_COOLDOWN_MS) : 0;
}

function resetEmbedCooldown() {
  embedCooldownUntil = 0;
  lastEmbedCooldownLogAt = 0;
}

function tripEmbedCooldown(rawText = "", status = 429) {
  const ignoreCooldown =
    String(process.env.RAG_IGNORE_EMBED_COOLDOWN || "").toLowerCase() === "true";
  if (ignoreCooldown) return;

  const isDailyQuota =
    /per day limit exceeded|EmbedContentRequestsPerDay|RESOURCE_EXHAUSTED/i.test(rawText);
  const parsedMs = parseRetryDelayMs(rawText);
  const cooldownMs =
    parsedMs || (isDailyQuota ? EMBED_DAILY_COOLDOWN_MS : EMBED_RATE_COOLDOWN_MS);
  embedCooldownUntil = Math.max(embedCooldownUntil, Date.now() + cooldownMs);

  const now = Date.now();
  if (now - lastEmbedCooldownLogAt > 60000) {
    lastEmbedCooldownLogAt = now;
    const mins = Math.ceil(cooldownMs / 60000);
    console.warn(
      `[RAG] Embed API ${status} cooldown active for ~${mins}m; falling back to keyword/DB search.`
    );
  }
}

// Target vector size. Gemini's gemini-embedding-001 returns 3072 numbers unless
// told otherwise, so we always request the configured size for consistency.
function targetEmbeddingDim() {
  const n = Number(process.env.EMBEDDING_DIMENSIONS || process.env.EMBEDDING_DIM || 768);
  return Number.isInteger(n) && n > 0 ? n : 768;
}

// Vectors from different models live in different spaces and must never be
// compared. The model tag rides along on the array (ignored by Mongo/JSON).
function tagVector(vector, modelTag) {
  if (Array.isArray(vector) && vector.length > 0) {
    Object.defineProperty(vector, "model", { value: modelTag, enumerable: false, configurable: true });
  }
  return vector;
}

async function embedWithOpenRouter(cleanText, { strict = false } = {}) {
  const openRouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
  if (!openRouterKey) return [];

  const model = (
    process.env.OPENROUTER_EMBEDDING_MODEL || "openai/text-embedding-3-small"
  ).trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const res = await fetch("https://openrouter.ai/api/v1/embeddings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openRouterKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        input: cleanText,
        // OpenAI text-embedding-3-* models can shorten vectors to match our size.
        ...(/text-embedding-3/i.test(model) ? { dimensions: targetEmbeddingDim() } : {}),
      }),
    });
    const raw = await res.text();
    if (!res.ok) {
      const msg = `OpenRouter Embed API ${res.status} (${model}): ${raw.slice(0, 200)}`;
      if (strict) throw new Error(msg);
      return [];
    }
    const data = JSON.parse(raw);
    const vec = data?.data?.[0]?.embedding;
    return Array.isArray(vec) && vec.length > 0 ? tagVector(vec, `openrouter:${model}`) : [];
  } catch (err) {
    if (strict) throw err;
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function embedText(text, { strict = false, bypassCooldown = false } = {}) {
  const cleanText = String(text || "").trim();
  if (!cleanText) {
    throw new Error("Cannot create an embedding from empty text.");
  }

  if (String(process.env.RAG_DISABLE_EMBEDDINGS || "").toLowerCase() === "true") {
    return [];
  }

  const model = (
    process.env.EMBEDDING_MODEL ||
    process.env.GEMINI_EMBEDDING_MODEL ||
    "gemini-embedding-001"
  ).trim();
  const cacheKey = `${model}:${cleanText.toLowerCase()}`;
  const cached = getCachedEmbedding(cacheKey);
  if (cached) return cached;

  const apiKey = (process.env.GEMINI_API_KEY || process.env.GEMINI_SECRET_KEY || "").trim();
  const outputDimensionality = targetEmbeddingDim();

  const inCooldown = !bypassCooldown && Date.now() < embedCooldownUntil;
  if (inCooldown || !apiKey) {
    const fallbackVec = await embedWithOpenRouter(cleanText, { strict: false });
    if (fallbackVec.length > 0) {
      setCachedEmbedding(cacheKey, fallbackVec);
      return fallbackVec;
    }
    const msg = !apiKey
      ? "Missing GEMINI_API_KEY for embeddings."
      : "Embed API cooldown active due to quota/rate limit.";
    if (strict) throw new Error(msg);
    return [];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  const payload = {
    content: { parts: [{ text: cleanText }] },
  };
  if (Number.isInteger(outputDimensionality) && outputDimensionality > 0) {
    payload.outputDimensionality = outputDimensionality;
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify(payload),
      }
    );

    const raw = await res.text();
    if (!res.ok) {
      if (res.status === 429) {
        tripEmbedCooldown(raw, res.status);
        const fallbackVec = await embedWithOpenRouter(cleanText, { strict: false });
        if (fallbackVec.length > 0) {
          setCachedEmbedding(cacheKey, fallbackVec);
          return fallbackVec;
        }
      } else {
        console.error(`[RAG] Embed API ${res.status} (${model}): ${raw.slice(0, 400)}`);
      }
      const msg = `Embed API ${res.status} (${model})`;
      if (strict) throw new Error(msg);
      return [];
    }

    let data;
    try {
      data = JSON.parse(raw);
    } catch (parseErr) {
      const msg = `Embed API invalid JSON (${model}): ${parseErr.message}`;
      if (strict) throw new Error(msg);
      console.error(`[RAG] ${msg}`);
      return [];
    }

    const values = Array.isArray(data?.embedding?.values) ? data.embedding.values : [];
    if (!values.length) {
      const msg = `Embed API (${model}) returned an empty vector.`;
      if (strict) throw new Error(msg);
      console.warn(`[RAG] ${msg}`);
      return [];
    }

    tagVector(values, `gemini:${model}`);
    setCachedEmbedding(cacheKey, values);
    return values;
  } catch (err) {
    if (strict) throw err;
    console.error("[RAG] Embedding fetch error:", err.message);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function embedFn(text) {
  return embedText(text, { strict: false });
}

async function backfillEmptyChunkEmbeddings({ limit = 50, delayMs = 400 } = {}) {
  const emptyChunks = await Chunk.find({
    $or: [{ embedding: { $exists: false } }, { embedding: { $size: 0 } }],
  })
    .select("_id text")
    .limit(limit)
    .lean();

  let updated = 0;
  for (const chunk of emptyChunks) {
    const vector = await embedText(chunk.text, {
      strict: false,
      bypassCooldown: true,
    });
    if (!Array.isArray(vector) || vector.length === 0) {
      break; // stop early if provider is still rate-limited
    }
    await Chunk.updateOne({ _id: chunk._id }, { $set: { embedding: vector } });
    updated += 1;
    if (delayMs > 0) await sleep(delayMs);
  }

  return { totalChecked: emptyChunks.length, updated };
}

function cosineSimilarity(vectorA, vectorB) {
  if (
    !Array.isArray(vectorA) ||
    !Array.isArray(vectorB) ||
    vectorA.length !== vectorB.length ||
    vectorA.length === 0
  ) {
    return 0;
  }

  let dotProduct = 0;
  let magnitudeA = 0;
  let magnitudeB = 0;

  for (let i = 0; i < vectorA.length; i++) {
    dotProduct += vectorA[i] * vectorB[i];
    magnitudeA += vectorA[i] * vectorA[i];
    magnitudeB += vectorB[i] * vectorB[i];
  }

  if (magnitudeA === 0 || magnitudeB === 0) {
    return 0;
  }

  return dotProduct / (Math.sqrt(magnitudeA) * Math.sqrt(magnitudeB));
}

async function vectorSearchFn(queryVector, { limit = 5, queryText = "", namespace = "" } = {}) {
  const chunkQuery = namespace ? { namespace } : {};
  const denseResults = [];

  if (Array.isArray(queryVector) && queryVector.length > 0) {
    const queryModel = queryVector.model || "";
    const embeddedChunks = await Chunk.find({
      ...chunkQuery,
      "embedding.0": { $exists: true },
      // Chunks written before model tagging have no tag; still compare those.
      ...(queryModel
        ? { "metadata.embeddingModel": { $in: [queryModel, null, ""] } }
        : {}),
    })
      .select("docId source text embedding namespace metadata")
      .lean();

    for (const chunk of embeddedChunks) {
      const score = cosineSimilarity(queryVector, chunk.embedding);
      if (score >= SIMILARITY_THRESHOLD) {
        denseResults.push({
          _id: chunk._id,
          docId: chunk.docId ? String(chunk.docId).replace(/^product_/, "") : "",
          source: chunk.source,
          text: chunk.text,
          namespace: chunk.namespace,
          score,
        });
      }
    }
    denseResults.sort((a, b) => b.score - a.score);
  }

  const terms = extractKeywords(extractRawQuestion(queryText));
  const sparseResults = [];

  if (terms.length) {
    const chunks = await Chunk.find({
      ...chunkQuery,
      $or: terms.map((term) => ({
        text: { $regex: escapeRegex(term), $options: "i" },
      })),
    })
      .select("docId source text namespace")
      .limit(25)
      .lean();

    for (const doc of chunks) {
      const score = scoreText(`${doc.source || ""} ${doc.text || ""}`, terms);
      if (score > 0) {
        sparseResults.push({
          _id: doc._id,
          docId: doc.docId ? String(doc.docId).replace(/^product_/, "") : "",
          source: doc.source || "chunk",
          text: doc.text || "",
          namespace: doc.namespace,
          score,
        });
      }
    }

    if (Product) {
      const productFilter = {
        isDeleted: { $ne: true },
        ...(namespace && namespace !== "catalog"
          ? { category: new RegExp(`^${escapeRegex(namespace)}$`, "i") }
          : {}),
        $or: terms.flatMap((term) => {
          const rx = new RegExp(escapeRegex(term), "i");
          return [
            { name: rx },
            { category: rx },
            { description: rx },
            { fabric: rx },
            { material: rx },
            { color: rx },
          ];
        }),
      };

      const products = await Product.find(productFilter)
        .select("name category price stock description fabric material color sizes")
        .limit(25)
        .lean();

      for (const p of products) {
        const summary = [
          `${p.name} (${p.category || "Fashion"})`,
          `Price: ${p.price}`,
          `Stock: ${p.stock ?? 0}`,
          p.material || p.fabric ? `Material: ${p.material || p.fabric}` : "",
          p.color ? `Color: ${p.color}` : "",
          p.description ? `Details: ${p.description}` : "",
        ]
          .filter(Boolean)
          .join(" | ");

        const score = scoreText(summary, terms);
        if (score > 0) {
          sparseResults.push({
            _id: p._id,
            docId: String(p._id),
            source: `product:${p.name}`,
            text: summary,
            category: p.category,
            color: p.color,
            material: p.material || p.fabric,
            stock: p.stock ?? 0,
            score,
          });
        }
      }
      sparseResults.sort((a, b) => b.score - a.score);
    }
  }

  const fused = fuseWithRRF(
    denseResults.slice(0, limit * 2),
    sparseResults.slice(0, limit * 2),
    60,
    limit
  );
  const graphContext = buildProductGraphContext(fused);
  if (graphContext && fused.length) {
    fused[0] = { ...fused[0], graphContext };
  }
  return fused;
}

async function postOpenAiCompatible({
  provider,
  apiKey,
  baseUrl,
  model,
  formattedMessages,
  tools,
  toolChoice,
  responseFormat,
}) {
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };

  if (provider === "openrouter" && baseUrl.includes("openrouter.ai")) {
    headers["HTTP-Referer"] =
      process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:5173";
    headers["X-Title"] = "NovaChic Assistant";
  }

  const hasTools = Array.isArray(tools) && tools.length > 0;
  let activeResponseFormat = hasTools ? null : responseFormat || null;
  const safeMessages = normalizeMessagesForProvider(formattedMessages, provider);
  const delays = [0, 350, 850];
  let lastStatus = 0;

  for (let attempt = 0; attempt < delays.length; attempt++) {
    if (delays[attempt] > 0) {
      await sleep(delays[attempt]);
    }

    const payload = {
      model,
      max_tokens: 700,
      temperature: 0.2,
      messages: safeMessages,
    };

    if (hasTools) {
      payload.tools = tools;
      payload.tool_choice = toolChoice || "auto";
    }

    if (activeResponseFormat) {
      payload.response_format = activeResponseFormat;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);

    try {
      const res = await fetch(baseUrl, {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify(payload),
      });

      const rawText = await res.text();
      lastStatus = res.status;

      if (!res.ok) {
        if (activeResponseFormat && (res.status === 400 || res.status === 422)) {
          console.warn(`[RAG] ${provider} rejected response_format; retrying plain completion.`);
          activeResponseFormat = null;
          continue;
        }

        if (res.status === 401 || res.status === 403) {
          console.error(`[RAG] ${provider} authentication failed (HTTP ${res.status}); check API key.`);
          return { ok: false, status: res.status, message: null, text: "" };
        }

        console.error(`[RAG] ${provider} HTTP ${res.status} (${model}):`, rawText.slice(0, 400));
        if ((res.status === 429 || res.status >= 500) && attempt < delays.length - 1) {
          continue;
        }
        return { ok: false, status: res.status, message: null, text: "" };
      }

      let data;
      try {
        data = JSON.parse(rawText);
      } catch (parseErr) {
        console.error(`[RAG] ${provider} invalid JSON (${model}):`, parseErr.message);
        return { ok: false, status: 502, message: null, text: "" };
      }

      const message = data.choices?.[0]?.message;
      if (!message) {
        return { ok: false, status: 502, message: null, text: "" };
      }

      const hasToolCalls = Array.isArray(message.tool_calls) && message.tool_calls.length > 0;
      const rawContent = typeof message.content === "string" ? message.content.trim() : "";

      if (!hasToolCalls && !rawContent) {
        return { ok: false, status: 502, message: null, text: "" };
      }

      const cleanedText = hasToolCalls
        ? ""
        : activeResponseFormat
          ? rawContent
          : stripSourceCitations(rawContent);

      return {
        ok: true,
        status: res.status,
        message: {
          ...message,
          content: cleanedText,
        },
        text: cleanedText,
      };
    } catch (err) {
      console.error(`[RAG] ${provider} fetch error:`, err.message);
      if (attempt < delays.length - 1) {
        continue;
      }
      return { ok: false, status: lastStatus || 503, message: null, text: "" };
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, status: lastStatus || 503, message: null, text: "" };
}

async function callChatCompletion({
  system,
  messages,
  prompt = "",
  tools,
  toolChoice,
  responseFormat,
} = {}) {
  const cleanPrompt = resolvePrompt(prompt, messages);
  const { provider, apiKey, baseUrl, model, fallbackGeminiKey } = resolveProviderConfig();

  if (!apiKey) {
    return null;
  }

  const formattedMessages = [
    ...(system ? [{ role: "system", content: system }] : []),
    ...(Array.isArray(messages) && messages.length
      ? messages
      : [{ role: "user", content: cleanPrompt }]),
  ];

  const primary = await postOpenAiCompatible({
    provider,
    apiKey,
    baseUrl,
    model,
    formattedMessages,
    tools,
    toolChoice,
    responseFormat,
  });

  if (primary.ok && primary.message) {
    return primary.message;
  }

  if (fallbackGeminiKey) {
    const geminiModel = (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
    const geminiBase = (process.env.GEMINI_OPENAI_BASE_URL || GEMINI_OPENAI_URL).trim();
    const secondary = await postOpenAiCompatible({
      provider: "gemini",
      apiKey: fallbackGeminiKey,
      baseUrl: geminiBase,
      model: geminiModel,
      formattedMessages,
      tools,
      toolChoice,
      responseFormat,
    });
    if (secondary.ok && secondary.message) {
      return secondary.message;
    }
  }

  return null;
}

async function generateChatReply({
  system,
  messages,
  prompt = "",
  rawQuery = "",
  matches = [],
  tools,
  toolChoice,
  responseFormat,
}) {
  const cleanPrompt = resolvePrompt(prompt, messages);
  const fallbackQuery = rawQuery || extractRawQuestion(cleanPrompt);
  const { apiKey } = resolveProviderConfig();

  if (!apiKey) {
    return formatFallback(matches, fallbackQuery);
  }

  const message = await callChatCompletion({
    system,
    messages,
    prompt: cleanPrompt,
    tools,
    toolChoice,
    responseFormat,
  });

  if (message?.content) {
    return responseFormat ? message.content : stripSourceCitations(message.content);
  }

  return formatFallback(matches, fallbackQuery);
}

module.exports = {
  embedText,
  embedFn,
  vectorSearchFn,
  callChatCompletion,
  generateChatReply,
  resetEmbedCooldown,
  backfillEmptyChunkEmbeddings,
};