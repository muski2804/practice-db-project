const mongoose = require("mongoose");

const EMBEDDING_DIM = Number(process.env.EMBEDDING_DIM || 768);

const chunkSchema = new mongoose.Schema(
  {
    docId: {
      type: String,
      required: true,
      unique: true,
      index: true,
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

    embedding: {
      type: [Number],
      default: [],
      validate: {
        validator: function (value) {
          if (!Array.isArray(value)) return false;
          // Allow empty arrays during lexical/keyword-only RAG warm-up or ingestion
          return value.length === 0 || value.length === EMBEDDING_DIM;
        },
        message: `Embedding must be empty or contain exactly ${EMBEDDING_DIM} numbers.`,
      },
    },
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.Chunk ||
  mongoose.model("Chunk", chunkSchema);