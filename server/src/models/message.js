const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
  {
    sessionId: { type: String, required: true, index: true },
    userId: { type: String, index: true, default: null },
    userEmail: { type: String, default: "" },
    roleScope: {
      type: String,
      enum: ["admin", "user", "guest"],
      default: "guest",
      index: true,
    },
    role: {
      type: String,
      enum: ["user", "assistant", "system", "tool"],
      required: true,
    },
    content: { type: String, required: true },
    sources: { type: [String], default: [] },
    standaloneQuery: { type: String, default: "" },
    retrievedChunkIds: { type: [String], default: [] },
  },
  { timestamps: true }
);

messageSchema.index({ roleScope: 1, userId: 1, sessionId: 1, createdAt: -1 });

module.exports =
  mongoose.models.Message || mongoose.model("Message", messageSchema);