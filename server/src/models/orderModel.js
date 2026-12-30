// server/src/models/orderModel.js
const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema(
  {
    user: {
      name: { type: String, required: true },
      email: { type: String, required: true },
      contact: { type: String, required: true },
      address: { type: String, required: true },
      city: { type: String, required: true }
    },
    items: [
      {
        productId: { type: mongoose.Schema.Types.Mixed }, // Supports numbers/strings for your product IDs
        name: { type: String, required: true },
        price: { type: Number, required: true },
        quantity: { type: Number, default: 1 }
      }
    ],
    totalAmount: { type: Number, required: true },
    paymentStatus: { type: String, default: 'Paid' }, 
    orderStatus: { type: String, default: 'Pending' } 
  },
  { timestamps: true }
);

module.exports = mongoose.model('Order', orderSchema);