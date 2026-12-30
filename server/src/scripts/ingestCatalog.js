const mongoose = require("mongoose");
const Chunk = require("../models/chunk");
const { chunkWithOverlap } = require("../services/ragChunker");
const { embedFn } = require("../services/aiClients");

let Product = null;
try {
  Product = require("../models/productModel");
} catch (_) {
  Product = require("../models/Product");
}

async function run() {
  await mongoose.connect(process.env.MONGO_URI);
  const products = await Product.find({ isDeleted: { $ne: true } }).lean();

  for (const p of products) {
    const text = [
      p.name,
      p.category ? `Category: ${p.category}` : "",
      `Price: ${p.price ?? 0}`,
      `Stock: ${p.stock ?? 0}`,
      p.color ? `Color: ${p.color}` : "",
      p.material || p.fabric ? `Material: ${p.material || p.fabric}` : "",
      p.description || "",
    ]
      .filter(Boolean)
      .join(" | ");

    const parts = chunkWithOverlap(text, { chunkSize: 500, overlap: 75 });
    const docId = String(p._id);
    const source = `product:${p.name}`;
    const namespace = String(p.category || "catalog").toLowerCase();

    for (let i = 0; i < parts.length; i++) {
      let embedding = [];
      try {
        embedding = await embedFn(parts[i]);
      } catch (_) {}

      await Chunk.updateOne(
        { docId, chunkIndex: i },
        {
          $set: {
            docId,
            chunkIndex: i,
            source,
            namespace,
            text: parts[i],
            embedding,
            metadata: { category: p.category || "Fashion", stock: p.stock ?? 0 },
          },
        },
        { upsert: true }
      );
    }
  }

  await mongoose.disconnect();
  console.log(`Ingested ${products.length} products.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});