const mongoose = require('mongoose');

const complaintSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true },
    subject: { type: String, default: 'Support Ticket', trim: true },
    message: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['Pending', 'Open', 'In Progress', 'Resolved'],
      default: 'Pending',
    },
    isReadByAdmin: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Complaint', complaintSchema);