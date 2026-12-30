const mongoose = require("mongoose");

// One document is split into several chunks, so docId is NOT unique on its own.
// (docId, chunkIndex) identifies a chunk.
const chunkSchema = new mongoose.Schema(
  {
    docId: {
      type: String,
      required: true,
      index: true,
    },

    chunkIndex: {
      type: Number,
      default: 0,
    },

    source: {
      type: String,
      required: true,
    },

    text: {
      type: String,
      required: true,
    },

    namespace: {
      type: String,
      default: "catalog",
      index: true,
    },

    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    // Empty while embeddings are unavailable (quota / no key); keyword search
    // still works then. The length depends on the embedding model, so it is not
    // pinned here: vectors of a different length simply score 0 at query time.
    embedding: {
      type: [Number],
      default: [],
    },
  },
  { timestamps: true }
);

chunkSchema.index({ docId: 1, chunkIndex: 1 }, { unique: true });

module.exports =
  mongoose.models.Chunk ||
  mongoose.model("Chunk", chunkSchema);
