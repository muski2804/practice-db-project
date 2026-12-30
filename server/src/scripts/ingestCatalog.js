// Re-index every active product into the RAG chunk collection.
// Usage (from server/): npm run ingest
require("dotenv").config();

const mongoose = require("mongoose");
const Chunk = require("../models/chunk");
const Product = require("../models/productModel");
const { syncProductToRag } = require("../services/productRagService");

async function run() {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is missing from the .env file");
  }

  await mongoose.connect(process.env.MONGO_URI);
  await Chunk.syncIndexes();

  const products = await Product.find({ isDeleted: { $ne: true } }).lean();
  let withVectors = 0;

  for (const p of products) {
    const chunks = await syncProductToRag(p);
    if (Array.isArray(chunks) && chunks.some((c) => c.embedding?.length)) {
      withVectors += 1;
    }
  }

  // Remove chunks of products that no longer exist or were soft-deleted, plus
  // legacy chunks an older version of this script stored under the bare id.
  const activeDocIds = products.map((p) => `product_${p._id}`);
  const removed = await Chunk.deleteMany({
    $or: [
      { docId: { $regex: /^product_/, $nin: activeDocIds } },
      { docId: { $regex: /^[a-f0-9]{24}$/ } },
    ],
  });

  await mongoose.disconnect();
  console.log(
    `Ingested ${products.length} products (${withVectors} with embeddings, ` +
      `${products.length - withVectors} keyword-only). Removed ${removed.deletedCount} stale chunk(s).`
  );
}

run().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
