const Chunk = require("../models/chunk");
const { embedText, embedFn } = require("./aiClients");

function splitText(text, chunkSize = 700, overlap = 100) {
  const clean = String(text || "").trim();
  if (!clean) return [];
  const chunks = [];
  let start = 0;
  while (start < clean.length) {
    const end = Math.min(start + chunkSize, clean.length);
    chunks.push(clean.slice(start, end));
    if (end === clean.length) break;
    start = Math.max(0, end - overlap);
  }
  return chunks;
}

async function ingestDocument({
  docId,
  source,
  text,
  namespace = "catalog",
  metadata = {},
  strictEmbeddings = false,
}) {
  const pieces = splitText(text);
  if (!pieces.length) return [];

  const expectedDim = Number(process.env.EMBEDDING_DIM || 0);
  const docs = [];

  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    let embedding = strictEmbeddings
      ? await embedText(piece, { strict: true })
      : await embedFn(piece);

    if (!Array.isArray(embedding)) embedding = [];

    if (expectedDim > 0 && embedding.length > 0 && embedding.length !== expectedDim) {
      const msg = `Embedding dimension mismatch for ${docId}: got ${embedding.length}, expected ${expectedDim}`;
      if (strictEmbeddings) throw new Error(msg);
      // Keep the chunk searchable by keyword instead of failing the whole ingest.
      console.warn(`[RAG] ${msg}; storing chunk without a vector.`);
      embedding = [];
    }

    docs.push({
      docId,
      chunkIndex: i,
      source,
      text: piece,
      namespace,
      metadata: { ...metadata, embeddingModel: embedding.model || "" },
      embedding,
    });
  }

  // Only replace existing chunks after all pieces are prepared
  await Chunk.deleteMany({ docId });
  return Chunk.insertMany(docs, { ordered: true });
}

module.exports = { ingestDocument, splitText };
