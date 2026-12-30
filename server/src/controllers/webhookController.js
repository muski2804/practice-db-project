const Stripe = require('stripe');
const Order = require('../models/orderModel');

if (!process.env.STRIPE_SECRET_KEY) {
  throw new Error('STRIPE_SECRET_KEY is missing from environment variables.');
}

if (!process.env.STRIPE_WEBHOOK_SECRET) {
  throw new Error('STRIPE_WEBHOOK_SECRET is missing from environment variables.');
}

const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

exports.handleStripeWebhook = async (req, res) => {
  const signature = req.headers['stripe-signature'];

  if (!signature) {
    return res.status(400).json({ message: 'Missing Stripe-Signature header.' });
  }

  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === 'payment_intent.succeeded') {
    const paymentIntent = event.data.object;
    const orderId = paymentIntent.metadata?.orderId;

    if (!orderId) {
      console.warn('payment_intent.succeeded received without metadata.orderId:', paymentIntent.id);
      return res.status(200).json({ received: true });
    }

    try {
      const updatedOrder = await Order.findOneAndUpdate(
        { _id: orderId, paymentStatus: { $ne: 'paid' } },
        {
          $set: {
            paymentStatus: 'paid',
            orderStatus: 'processing',
            paidAt: new Date(),
            stripePaymentIntentId: paymentIntent.id,
          },
        },
        { new: true }
      );

      if (!updatedOrder) {
        console.log(`Order ${orderId} already marked paid or not found.`);
      }
    } catch (dbError) {
      console.error('Failed to update order from Stripe webhook:', dbError);
      return res.status(500).json({ message: 'Failed to update order status.' });
    }
  }

  return res.status(200).json({ received: true });
};