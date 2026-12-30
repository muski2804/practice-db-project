import { useState, useMemo, useEffect, useRef } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { PaymentElement, useStripe, useElements } from "@stripe/react-stripe-js";
import { toast } from "react-toastify";
import api from "../api/axios";
import Sidebar from "../components/Sidebar";
import { clearCart } from "../redux/cartSlice";

function getUserCartKey() {
  try {
    const rawUser = localStorage.getItem("user");
    const user = rawUser ? JSON.parse(rawUser) : null;
    const identifier =
      user?._id ||
      user?.id ||
      user?.email ||
      localStorage.getItem("email");

    return identifier
      ? `cart_items_${String(identifier).trim().toLowerCase()}`
      : "cart_items_guest";
  } catch {
    return "cart_items_guest";
  }
}

function getStoredUser() {
  try {
    const raw = localStorage.getItem("user");
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function Checkout() {
  const location = useLocation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const stripe = useStripe();
  const elements = useElements();
  const reduxCartItems = useSelector((state) => state.cart?.items || []);
  const redirectTimerRef = useRef(null);

  const storedUser = useMemo(() => getStoredUser(), []);
  const currentUserId = storedUser?._id || storedUser?.id || "";
  const currentUserEmail = storedUser?.email || localStorage.getItem("email") || "";
  const currentUserPhone = storedUser?.phone || localStorage.getItem("phone") || "";
  const currentUserName =
    storedUser?.name ||
    storedUser?.username ||
    localStorage.getItem("username") ||
    "";

  const cartItems = useMemo(() => {
    if (Array.isArray(location.state?.cartItems) && location.state.cartItems.length > 0) {
      return location.state.cartItems;
    }
    if (reduxCartItems.length > 0) {
      return reduxCartItems;
    }
    try {
      const userCart = JSON.parse(localStorage.getItem(getUserCartKey()) || "[]");
      if (Array.isArray(userCart) && userCart.length > 0) return userCart;
      const legacyCart = JSON.parse(localStorage.getItem("cart_items") || "[]");
      return Array.isArray(legacyCart) ? legacyCart : [];
    } catch {
      return [];
    }
  }, [location.state?.cartItems, reduxCartItems]);

  const normalizedItems = useMemo(
    () =>
      cartItems.map((item) => ({
        ...item,
        qty: Number(item.qty ?? item.quantity ?? 1),
        price: Number(item.price ?? 0),
      })),
    [cartItems]
  );

  const [paymentMethod, setPaymentMethod] = useState(
    location.state?.paymentMethod || "Card"
  );

  const grandTotal =
    location.state?.grandTotal ??
    normalizedItems.reduce((acc, i) => acc + i.price * i.qty, 0);

  const [shippingAddress, setShippingAddress] = useState({
    fullName: currentUserName,
    email: currentUserEmail,
    address: storedUser?.address || "",
    city: storedUser?.city || "",
    phone: currentUserPhone.replace(/\D/g, "").slice(0, 11),
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === "phone") {
      const numericVal = value.replace(/\D/g, "");
      if (numericVal.length <= 11) {
        setShippingAddress({ ...shippingAddress, [name]: numericVal });
      }
      return;
    }
    setShippingAddress({ ...shippingAddress, [name]: value });
  };

  const handleSubmitOrder = async (e) => {
    e.preventDefault();

    if (shippingAddress.phone.length < 11) {
      toast.error("Mobile number must be exactly 11 digits.");
      return;
    }

    if (normalizedItems.length === 0 || grandTotal <= 0) {
      toast.error("Your cart is empty.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const cleanEmail = (shippingAddress.email || currentUserEmail).trim();
      let paymentIntentId = null;

      if (paymentMethod === "Card") {
        if (!stripe || !elements) {
          throw new Error("Stripe has not finished loading yet. Please try again.");
        }

        // 1. Create a PaymentIntent on your backend
        const { data: intentData } = await api.post("/payments/create-intent", {
          amount: Math.round(grandTotal * 100), // amount in cents
          currency: "usd",
          customerEmail: cleanEmail,
        });

        const clientSecret = intentData?.clientSecret;
        if (!clientSecret) {
          throw new Error(intentData?.message || "Failed to initialize Stripe payment.");
        }

        // 2. Validate PaymentElement fields
        const { error: submitError } = await elements.submit();
        if (submitError) {
          throw new Error(submitError.message || "Please check your card details.");
        }

        // 3. Confirm card payment with Stripe without leaving the page if succeeded
        const { error: stripeError, paymentIntent } = await stripe.confirmPayment({
          elements,
          clientSecret,
          confirmParams: {
            return_url: `${window.location.origin}/checkout`,
            payment_method_data: {
              billing_details: {
                name: shippingAddress.fullName,
                email: cleanEmail,
                phone: shippingAddress.phone,
                address: {
                  line1: shippingAddress.address,
                  city: shippingAddress.city,
                },
              },
            },
          },
          redirect: "if_required",
        });

        if (stripeError) {
          throw new Error(stripeError.message || "Card payment failed.");
        }

        if (paymentIntent && paymentIntent.status !== "succeeded") {
          throw new Error(`Payment status: ${paymentIntent.status}`);
        }

        paymentIntentId = paymentIntent?.id || null;
      }

      // 4. Create the order in your database after payment succeeds (or for COD)
      const orderData = {
        ...(currentUserId ? { userId: currentUserId } : {}),
        email: cleanEmail,
        username: storedUser?.username || localStorage.getItem("username") || "",
        user: {
          ...(currentUserId ? { _id: currentUserId } : {}),
          name: shippingAddress.fullName,
          email: cleanEmail,
          contact: shippingAddress.phone,
          phone: shippingAddress.phone,
          address: shippingAddress.address,
          city: shippingAddress.city,
        },
        items: normalizedItems.map((item) => ({
          productId: item._id || item.id || null,
          name: item.name,
          price: item.price,
          quantity: item.qty,
        })),
        totalAmount: grandTotal,
        paymentMethod,
        ...(paymentIntentId ? { paymentIntentId } : {}),
        paymentStatus: paymentMethod === "COD" ? "Pending" : "Paid",
        orderStatus: "Pending",
      };

      const { data } = await api.post("/orders", orderData);

      if (data?.success === false) {
        throw new Error(data.message || "Failed to place order");
      }

      dispatch(clearCart());
      localStorage.removeItem(getUserCartKey());
      localStorage.removeItem("cart_items");
      window.dispatchEvent(new Event("storage"));

      const createdId = data?.order?._id || data?._id || "";
      toast.success(
        createdId
          ? `Your order has been placed! Order ID: ${createdId}`
          : "Your order has been placed!",
        {
          toastId: `order-placed-${createdId || Date.now()}`,
          autoClose: 3500,
        }
      );

      redirectTimerRef.current = setTimeout(() => {
        navigate("/shop", { replace: true });
      }, 1000);
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.message ||
        "Failed to place order";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const inputStyle = {
    width: "100%",
    padding: "10px",
    borderRadius: "4px",
    border: "1px solid #333",
    background: "#000",
    color: "#fff",
    boxSizing: "border-box",
  };

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#000000", color: "#f5f5f5", fontFamily: "sans-serif" }}>
      <Sidebar />
      <main style={{ flex: 1, marginLeft: "260px", padding: "35px", boxSizing: "border-box", backgroundColor: "#000000" }}>
        <header style={{ borderBottom: "1px solid #222", paddingBottom: "20px", marginBottom: "25px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ color: "#888", fontSize: "11px", letterSpacing: "2px", fontWeight: "700", textTransform: "uppercase" }}>Checkout</div>
            <h2 style={{ color: "#ffffff", margin: "4px 0 0 0", fontSize: "24px", fontWeight: "600" }}>Complete Your Order</h2>
          </div>
          <Link to="/cart" style={{ color: "#aaa", textDecoration: "none", fontSize: "13px" }}>
            ← Back to Cart
          </Link>
        </header>

        {error && (
          <div style={{ color: "#fca5a5", marginBottom: "16px", padding: "10px", background: "#450a0a", border: "1px solid #991b1b", borderRadius: "4px" }}>
            {error}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: "20px" }}>
          {/* Shipping & Payment Form */}
          <form onSubmit={handleSubmitOrder} style={{ background: "#111", border: "1px solid #222", borderRadius: "8px", padding: "20px" }}>
            <h3 style={{ fontSize: "16px", marginBottom: "16px", color: "#fff" }}>SHIPPING & CONTACT INFORMATION</h3>

            <div style={{ marginBottom: "12px" }}>
              <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", fontWeight: "bold", color: "#aaa" }}>Full Name</label>
              <input
                type="text"
                name="fullName"
                required
                value={shippingAddress.fullName}
                onChange={handleChange}
                placeholder="John Doe"
                style={inputStyle}
              />
            </div>

            <div style={{ marginBottom: "12px" }}>
              <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", fontWeight: "bold", color: "#aaa" }}>Email Address</label>
              <input
                type="email"
                name="email"
                required
                value={shippingAddress.email}
                onChange={handleChange}
                placeholder="customer@example.com"
                style={inputStyle}
              />
            </div>

            <div style={{ marginBottom: "12px" }}>
              <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", fontWeight: "bold", color: "#aaa" }}>Street Address</label>
              <input
                type="text"
                name="address"
                required
                value={shippingAddress.address}
                onChange={handleChange}
                placeholder="House #123, Street Name"
                style={inputStyle}
              />
            </div>

            <div style={{ marginBottom: "12px" }}>
              <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", fontWeight: "bold", color: "#aaa" }}>City</label>
              <input
                type="text"
                name="city"
                required
                value={shippingAddress.city}
                onChange={handleChange}
                placeholder="Lahore"
                style={inputStyle}
              />
            </div>

            <div style={{ marginBottom: "20px" }}>
              <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", fontWeight: "bold", color: "#aaa" }}>Phone Number (11 Digits Max)</label>
              <input
                type="tel"
                name="phone"
                required
                maxLength="11"
                value={shippingAddress.phone}
                onChange={handleChange}
                placeholder="03001234567"
                style={inputStyle}
              />
              <span style={{ fontSize: "11px", color: "#666", marginTop: "4px", display: "block" }}>
                {shippingAddress.phone.length}/11 digits entered
              </span>
            </div>

            {/* Payment Method Selector */}
            <div style={{ borderTop: "1px solid #222", paddingTop: "18px", marginBottom: "18px" }}>
              <h3 style={{ fontSize: "16px", marginBottom: "12px", color: "#fff" }}>PAYMENT METHOD</h3>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "16px" }}>
                <button
                  type="button"
                  onClick={() => setPaymentMethod("Card")}
                  style={{
                    padding: "10px",
                    borderRadius: "6px",
                    border: paymentMethod === "Card" ? "1px solid #fff" : "1px solid #333",
                    background: paymentMethod === "Card" ? "#fff" : "#000",
                    color: paymentMethod === "Card" ? "#000" : "#ccc",
                    fontWeight: "bold",
                    fontSize: "13px",
                    cursor: "pointer",
                  }}
                >
                  Credit / Debit Card (Stripe)
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod("COD")}
                  style={{
                    padding: "10px",
                    borderRadius: "6px",
                    border: paymentMethod === "COD" ? "1px solid #fff" : "1px solid #333",
                    background: paymentMethod === "COD" ? "#fff" : "#000",
                    color: paymentMethod === "COD" ? "#000" : "#ccc",
                    fontWeight: "bold",
                    fontSize: "13px",
                    cursor: "pointer",
                  }}
                >
                  Cash on Delivery (COD)
                </button>
              </div>

              {paymentMethod === "Card" && (
                <div
                  style={{
                    background: "#0a0a0a",
                    border: "1px solid #262626",
                    borderRadius: "6px",
                    padding: "14px",
                  }}
                >
                  <PaymentElement
                    options={{
                      appearance: {
                        theme: "night",
                      },
                    }}
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || normalizedItems.length === 0 || (paymentMethod === "Card" && !stripe)}
              style={{
                width: "100%",
                padding: "12px",
                cursor: "pointer",
                fontWeight: "bold",
                background: "#fff",
                color: "#000",
                border: "none",
                borderRadius: "6px",
              }}
            >
              {loading
                ? "Processing..."
                : paymentMethod === "COD"
                ? "Place Order via Cash on Delivery"
                : `Pay $${grandTotal.toFixed(2)} & Place Order`}
            </button>
          </form>

          {/* Order Review Sidebar */}
          <div style={{ background: "#111", border: "1px solid #222", borderRadius: "8px", padding: "20px", height: "fit-content" }}>
            <h3 style={{ fontSize: "16px", marginBottom: "16px", color: "#fff" }}>ORDER SUMMARY</h3>
            <div style={{ marginBottom: "12px", maxHeight: "200px", overflowY: "auto" }}>
              {normalizedItems.map((item, idx) => (
                <div key={item._id || item.id || idx} style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "8px", color: "#ccc" }}>
                  <span>{item.name} (x{item.qty})</span>
                  <strong style={{ color: "#fff" }}>${(item.price * item.qty).toFixed(2)}</strong>
                </div>
              ))}
            </div>

            <div style={{ borderTop: "1px solid #333", paddingTop: "12px", marginTop: "12px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", fontSize: "13px", color: "#aaa" }}>
                <span>Payment Method</span>
                <strong style={{ color: paymentMethod === "COD" ? "#22c55e" : "#fff" }}>
                  {paymentMethod === "COD" ? "Cash on Delivery" : "Credit / Debit Card"}
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "16px", fontWeight: "bold", marginTop: "8px", color: "#fff" }}>
                <span>Total</span>
                <span>${grandTotal.toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default Checkout;