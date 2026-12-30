import { useState } from "react";
import { PaymentElement, useStripe, useElements } from "@stripe/react-stripe-js";

export default function CardCheckoutForm({ userToken }) {
  const stripe = useStripe();
  const elements = useElements();
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);

  const handlePayment = async (e) => {
    e.preventDefault();
    if (!stripe || !elements) return;

    setLoading(true);
    setStatus("");

    // 1. Create a PaymentIntent on your backend for the authenticated user
    const res = await fetch("/api/create-payment-intent", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ amount: 2500, currency: "usd" }), // $25.00 in cents
    });
    const { clientSecret, error: backendError } = await res.json();

    if (backendError || !clientSecret) {
      setStatus(backendError || "Could not initialize payment.");
      setLoading(false);
      return;
    }

    // 2. Validate form fields, then confirm the card payment with Stripe
    const { error: submitError } = await elements.submit();
    if (submitError) {
      setStatus(submitError.message);
      setLoading(false);
      return;
    }

    const { error } = await stripe.confirmPayment({
      elements,
      clientSecret,
      confirmParams: {
        return_url: `${window.location.origin}/payment-success`,
      },
    });

    if (error) {
      setStatus(error.message || "Card payment failed.");
    }

    setLoading(false);
  };

  return (
    <form onSubmit={handlePayment}>
      <PaymentElement />
      <button type="submit" disabled={!stripe || loading}>
        {loading ? "Processing Card..." : "Pay $25.00"}
      </button>
      {status && <p>{status}</p>}
    </form>
  );
}