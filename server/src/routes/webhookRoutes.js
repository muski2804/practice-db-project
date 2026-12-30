const express = require('express');
const router = express.Router();
const webhookController = require('../controllers/webhookController');

const handleStripeWebhook =
  typeof webhookController === 'function'
    ? webhookController
    : webhookController?.handleStripeWebhook;

if (typeof handleStripeWebhook !== 'function') {
  throw new Error(
    'webhookController must export handleStripeWebhook as a function. Check ../controllers/webhookController.js and its Order model path.'
  );
}

// Raw body middleware is required here so Stripe can verify the signature
router.post(
  '/stripe',
  express.raw({ type: 'application/json' }),
  handleStripeWebhook
);

module.exports = router;