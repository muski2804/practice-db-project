import { useEffect, useState } from "react";
import Sidebar from "../../components/Sidebar";
import { BACKEND_URL } from "../../config.js";

export default function Orders() {
  const [orders, setOrders] = useState([]);
  const [filter, setFilter] = useState("All");
  const [loading, setLoading] = useState(true);

  const token = localStorage.getItem("token");
  const headers = {
    "Content-Type": "application/json",
    ...(token && { Authorization: `Bearer ${token}` }),
  };

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/orders`, { headers });
      if (res.ok) {
        const data = await res.json();
        setOrders(Array.isArray(data.orders) ? data.orders : Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error("Failed to fetch orders:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  const handleOrderAction = async (orderId, endpoint, message) => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/orders/${orderId}/${endpoint}`, {
        method: "PUT",
        headers,
      });
      const data = await res.json();
      if (data.success || res.ok) {
        alert(message);
        fetchOrders();
      } else {
        alert("Action failed: " + (data.message || "Error updating order"));
      }
    } catch (err) {
      alert("Error: " + err.message);
    }
  };

  const filteredOrders = orders.filter((o) => {
    const current = o.orderStatus || "Pending";
    if (filter === "All") return true;
    return current === filter;
  });

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#000000", color: "#f5f5f5", fontFamily: "sans-serif" }}>
      <Sidebar />
      <main style={{ padding: "35px", flex: 1, marginLeft: "260px", boxSizing: "border-box", backgroundColor: "#000000" }}>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #222", paddingBottom: "20px", marginBottom: "25px" }}>
          <div>
            <span style={{ color: "#888", fontSize: "11px", letterSpacing: "2px", fontWeight: "700", textTransform: "uppercase" }}>
              NovaChic Fulfillment
            </span>
            <h1 style={{ color: "#fff", margin: "4px 0 0 0", fontSize: "24px" }}>Orders Management ({orders.length})</h1>
          </div>
          <div style={{ display: "flex", gap: "10px" }}>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              style={{ background: "#111", color: "#fff", border: "1px solid #333", padding: "8px 12px", borderRadius: "6px", fontSize: "13px" }}
            >
              <option value="All">All Orders</option>
              <option value="Pending">Pending Approval</option>
              <option value="Packed">Packed</option>
              <option value="Cancelled">Rejected / Cancelled</option>
            </select>
            <button
              onClick={fetchOrders}
              style={{ background: "#111", color: "#fff", border: "1px solid #333", padding: "8px 14px", borderRadius: "6px", cursor: "pointer", fontSize: "12px", fontWeight: "bold" }}
            >
              🔄 Refresh
            </button>
          </div>
        </header>

        {loading ? (
          <p style={{ color: "#888" }}>Loading orders...</p>
        ) : filteredOrders.length === 0 ? (
          <div style={{ background: "#111", border: "1px solid #222", padding: "30px", borderRadius: "8px", color: "#777" }}>
            No orders found for this filter.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            {filteredOrders.map((order) => {
              const status = order.orderStatus || "Pending";
              return (
                <div key={order._id} style={{ background: "#111111", border: "1px solid #222222", padding: "20px", borderRadius: "8px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <div>
                      <strong style={{ fontSize: "15px", color: "#fff" }}>Order #{order._id}</strong>
                      <div style={{ fontSize: "13px", color: "#aaa", marginTop: "6px" }}>
                        Customer: <span style={{ color: "#fff" }}>{order.user?.name || "Customer"}</span> ({order.user?.email || order.user?.contact || "No contact"})
                      </div>
                      <div style={{ fontSize: "12px", color: "#777", marginTop: "4px" }}>
                        Shipping Address: {order.user?.address || "Standard Delivery Address"}
                      </div>
                    </div>

                    <div style={{ textAlign: "right" }}>
                      <span
                        style={{
                          fontSize: "11px",
                          fontWeight: "bold",
                          padding: "4px 10px",
                          borderRadius: "4px",
                          background: status === "Cancelled" ? "rgba(239,68,68,0.15)" : status === "Packed" ? "rgba(59,130,246,0.15)" : "rgba(234,179,8,0.15)",
                          color: status === "Cancelled" ? "#f87171" : status === "Packed" ? "#60a5fa" : "#eab308",
                        }}
                      >
                        {status}
                      </span>
                      <div style={{ fontSize: "18px", fontWeight: "bold", marginTop: "8px", color: "#fff" }}>
                        ${Number(order.totalAmount || 0).toFixed(2)}
                      </div>
                    </div>
                  </div>

                  {status === "Pending" && (
                    <div style={{ marginTop: "16px", paddingTop: "14px", borderTop: "1px solid #1f1f1f", display: "flex", gap: "10px" }}>
                      <button
                        onClick={() => handleOrderAction(order._id, "pack", "Order accepted and moved to Packed Orders!")}
                        style={{ background: "#ffffff", color: "#000000", border: "none", padding: "8px 16px", borderRadius: "5px", fontWeight: "bold", fontSize: "12px", cursor: "pointer" }}
                      >
                        ✔ Accept & Pack Order
                      </button>
                      <button
                        onClick={() => handleOrderAction(order._id, "cancel", "Order rejected / marked not accepted.")}
                        style={{ background: "#1a1a1a", color: "#f87171", border: "1px solid #444", padding: "8px 16px", borderRadius: "5px", fontWeight: "bold", fontSize: "12px", cursor: "pointer" }}
                      >
                        ✖ Reject / Out of Stock
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}