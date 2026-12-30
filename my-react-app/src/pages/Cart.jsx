import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import Sidebar from "../components/Sidebar";
import { addToCart, removeFromCart } from "../redux/cartSlice"; // adjust path if needed
import { BACKEND_URL } from "../config.js";

const getImageUrl = (img) => {
  if (!img) return "";
  if (img.startsWith("http")) return img;
  return `${BACKEND_URL}${img.startsWith("/") ? "" : "/"}${img}`;
};

function Cart() {
  const dispatch = useDispatch();
  const reduxItems = useSelector((state) => state.cart?.items ?? []);

  // Normalize Redux items so they work whether they use _id/id or quantity/qty
  const items = reduxItems.map((item) => ({
    ...item,
    id: item._id ?? item.id,
    qty: Number(item.qty ?? item.quantity ?? 1),
    price: Number(item.price ?? 0),
  }));

  const [paymentMethod, setPaymentMethod] = useState("COD");

  // Keep localStorage synced with Redux cart items
  useEffect(() => {
    localStorage.setItem("cart_items", JSON.stringify(items));
  }, [items]);

  // Handle quantity adjustments (+ / -) via Redux
  const updateQty = (item, delta) => {
    const currentQty = item.qty;
    const nextQty = currentQty + delta;

    if (nextQty <= 0) {
      dispatch(removeFromCart(item.id));
      return;
    }

    // If delta is +1, addToCart increments by 1; if -1, we pass a delta or update slice
    if (delta > 0) {
      dispatch(addToCart({ ...item, quantity: delta }));
    } else {
      dispatch(addToCart({ ...item, quantity: delta }));
    }
  };

  const subtotal = items.reduce((acc, curr) => acc + curr.price * curr.qty, 0);
  const totalCount = items.reduce((acc, i) => acc + i.qty, 0);

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#000000", color: "#f5f5f5", fontFamily: "sans-serif" }}>
      <Sidebar />
      <main style={{ flex: 1, marginLeft: "260px", padding: "35px", boxSizing: "border-box", backgroundColor: "#000000" }}>
        
        <header style={{ borderBottom: "1px solid #222", paddingBottom: "20px", marginBottom: "25px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ color: "#888", fontSize: "11px", letterSpacing: "2px", fontWeight: "700", textTransform: "uppercase" }}>Your Selection</div>
            <h2 style={{ color: "#ffffff", margin: "4px 0 0 0", fontSize: "24px", fontWeight: "600" }}>Shopping Bag ({totalCount})</h2>
          </div>
          <Link to="/shop" style={{ color: "#aaa", textDecoration: "none", fontSize: "13px" }}>
            ← Continue Shopping
          </Link>
        </header>

        {items.length === 0 ? (
          <div style={{ background: "#111", border: "1px solid #222", borderRadius: "8px", textAlign: "center", padding: "60px" }}>
            <h2 style={{ fontSize: "22px", color: "#fff" }}>YOUR BAG IS EMPTY</h2>
            <p style={{ color: "#888", marginBottom: "20px" }}>Explore our latest street style drops.</p>
            <Link to="/shop" style={{ background: "#fff", color: "#000", padding: "10px 20px", borderRadius: "6px", textDecoration: "none", fontWeight: "bold" }}>
              Shop Collections
            </Link>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "1.8fr 1fr", gap: "20px" }}>
            {/* Cart Items List */}
            <div style={{ background: "#111", border: "1px solid #222", borderRadius: "8px", padding: "20px" }}>
              {items.map((item) => (
                <div key={item.id} style={{ padding: "16px 0", display: "flex", gap: "16px", alignItems: "center", borderBottom: "1px solid #222" }}>
                  <img
                    src={getImageUrl(item.image || item.images?.[0])}
                    alt={item.name}
                    style={{ width: "70px", height: "70px", objectFit: "cover", borderRadius: "6px" }}
                  />
                  <div style={{ flex: 1 }}>
                    <strong style={{ fontSize: "14px", color: "#fff" }}>{item.name}</strong>
                    {item.size && <small style={{ display: "block", color: "#888" }}>Size: {item.size}</small>}
                    <strong style={{ display: "block", marginTop: "4px", color: "#fff" }}>${item.price.toFixed(2)}</strong>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <button
                      type="button"
                      onClick={() => updateQty(item, -1)}
                      style={{ padding: "4px 10px", cursor: "pointer", fontWeight: 800, background: "#222", color: "#fff", border: "1px solid #333", borderRadius: "4px" }}
                    >
                      -
                    </button>
                    <span style={{ fontWeight: 800, fontSize: "14px", color: "#fff" }}>{item.qty}</span>
                    <button
                      type="button"
                      onClick={() => updateQty(item, 1)}
                      style={{ padding: "4px 10px", cursor: "pointer", fontWeight: 800, background: "#222", color: "#fff", border: "1px solid #333", borderRadius: "4px" }}
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Order Summary & COD Payment Options */}
            <div style={{ background: "#111", border: "1px solid #222", borderRadius: "8px", padding: "20px", height: "fit-content" }}>
              <h2 style={{ fontSize: "18px", color: "#fff", marginBottom: "16px" }}>ORDER SUMMARY</h2>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px", color: "#aaa", fontSize: "13px" }}>
                <span>Subtotal</span>
                <strong style={{ color: "#fff" }}>${subtotal.toFixed(2)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px", color: "#aaa", fontSize: "13px" }}>
                <span>Standard Shipping</span>
                <strong style={{ color: "#22c55e" }}>FREE</strong>
              </div>

              {/* Payment Method Selector */}
              <div style={{ margin: "16px 0", borderTop: "1px solid #333", paddingTop: "12px" }}>
                <label style={{ display: "block", fontSize: "13px", fontWeight: "bold", marginBottom: "8px", color: "#aaa" }}>
                  PAYMENT METHOD
                </label>
                <div style={{ display: "flex", gap: "12px", flexDirection: "column" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", cursor: "pointer", color: "#fff" }}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="COD"
                      checked={paymentMethod === "COD"}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    />
                    Cash on Delivery (COD)
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", cursor: "pointer", color: "#fff" }}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="Card"
                      checked={paymentMethod === "Card"}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    />
                    Credit / Debit Card
                  </label>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #333", paddingTop: "12px", marginTop: "12px" }}>
                <strong style={{ fontSize: "16px", color: "#fff" }}>Total</strong>
                <strong style={{ fontSize: "20px", color: "#fff" }}>${subtotal.toFixed(2)}</strong>
              </div>

              <Link
                to="/checkout"
                state={{ cartItems: items, paymentMethod, grandTotal: subtotal }}
                style={{ display: "block", textAlign: "center", textDecoration: "none", marginTop: "16px", background: "#fff", color: "#000", padding: "12px", borderRadius: "6px", fontWeight: "bold" }}
              >
                PROCEED TO CHECKOUT
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default Cart;