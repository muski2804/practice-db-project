const Stripe = require('stripe');

if (!process.env.STRIPE_SECRET_KEY) {
  throw new Error('STRIPE_SECRET_KEY is missing from environment variables.');
}

const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

// Removes characters Stripe forbids in statement descriptors (<, >, \, ', ", *)
const sanitizeDescriptor = (value) =>
  String(value || '')
    .replace(/[<>\\'"*]/g, '')
    .trim();

exports.createPaymentIntent = async (req, res) => {
  try {
    // IMPORTANT:
    // Replace this example with a server-side order/cart lookup.
    // Never trust a price or total supplied by the browser.
    const {
      amount,
      currency = 'usd',
      orderId,
      items = [],
    } = req.body;

    if (!Number.isInteger(amount) || amount < 50) {
      return res.status(400).json({
        message: 'Invalid payment amount.',
      });
    }

    const shortOrderRef = orderId
      ? sanitizeDescriptor(String(orderId).slice(-6)).toUpperCase()
      : Date.now().toString().slice(-6);

    const itemSummary = Array.isArray(items) && items.length > 0
      ? items
          .map((item) =>
            item.size
              ? `${item.name} (${item.size}) x${item.quantity || 1}`
              : `${item.name} x${item.quantity || 1}`
          )
          .join(', ')
      : 'Apparel, Perfume & Accessories';

    // statement_descriptor_suffix is appended after prefix + "* " (22 chars total)
    const suffix = sanitizeDescriptor(`ORD-${shortOrderRef}`).slice(0, 10);

    const paymentIntent = await stripe.paymentIntents.create({
      amount,
      currency: currency.toLowerCase(),
      description: `NovaChic Order #${shortOrderRef} - ${itemSummary}`.slice(0, 1000),
      statement_descriptor_suffix: suffix,
      metadata: {
        ...(req.user?._id && { userId: req.user._id.toString() }),
        orderId: String(orderId || shortOrderRef),
        items: itemSummary.slice(0, 500),
      },
      automatic_payment_methods: {
        enabled: true,
      },
    });

    return res.status(200).json({
      clientSecret: paymentIntent.client_secret,
    });
  } catch (error) {
    console.error('Stripe payment error:', error);

    return res.status(500).json({
      message: 'Unable to initialize payment.',
    });
  }
};