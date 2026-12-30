// Shared RAG helpers: chunking, Reciprocal Rank Fusion and the product graph
// summary. The chat flow itself lives in ragChat.js.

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

// Fuses a dense (vector) and a sparse (keyword) ranking. Items are keyed by
// docId first, so a product found both as a vector chunk and as a keyword
// product hit is counted once with a combined score instead of twice.
function fuseWithRRF(denseList = [], sparseList = [], k = 60, limit = 8) {
  const scores = new Map();
  const items = new Map();

  const addList = (list = []) => {
    list.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
      const key = String(item.docId || item._id || item.source || `idx_${idx}`);
      if (!items.has(key)) items.set(key, item);
      else items.set(key, { ...item, ...items.get(key) });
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
        p.price != null ? `PRICE:${p.price}` : "",
        `STOCK:${p.stock ?? 0}`,
      ].filter(Boolean);
      return `(${p.name || p.source}) -[${edges.join(", ")}]->`;
    })
    .join("\n");
}

module.exports = {
  chunkWithOverlap,
  fuseWithRRF,
  buildProductGraphContext,
};
