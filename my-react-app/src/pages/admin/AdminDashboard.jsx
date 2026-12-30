import { useEffect, useState } from "react";
import Sidebar from "../../components/Sidebar";
import CustomerChatWidget from "../../components/CustomerChatWidget";
import { BACKEND_URL } from "../../config.js";
export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState("overview");
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filter States
  const [orderStatusFilter, setOrderStatusFilter] = useState("All");
  const [userRoleFilter, setUserRoleFilter] = useState("All");

  const token = localStorage.getItem("token");
  const headers = {
    "Content-Type": "application/json",
    ...(token && { Authorization: `Bearer ${token}` }),
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const [orderRes, prodRes, userRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/orders`, { headers }),
        fetch(`${BACKEND_URL}/api/products`, { headers }),
        fetch(`${BACKEND_URL}/api/users`, { headers }),
      ]);

      if (orderRes.ok) {
        const orderData = await orderRes.json();
        setOrders(orderData.orders || orderData);
      }
      if (prodRes.ok) {
        const prodData = await prodRes.json();
        setProducts(prodData.products || prodData);
      }
      if (userRes.ok) {
        const userData = await userRes.json();
        setUsers(userData.users || userData);
      }
    } catch (err) {
      console.error("Error fetching admin data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Order Actions (Accept/Pack or Cancel/Reject)
  const handleOrderStatus = async (orderId, endpoint, successMessage) => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/orders/${orderId}/${endpoint}`, {
        method: "PUT",
        headers,
      });
      const data = await response.json();
      if (data.success || response.ok) {
        alert(successMessage);
        fetchData();
      } else {
        alert("Action failed: " + (data.message || "Unknown error"));
      }
    } catch (err) {
      alert("Action failed: " + err.message);
    }
  };

  // Metrics Calculations
  const totalRevenue = orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const pendingOrdersCount = orders.filter(o => o.orderStatus === "Pending" || !o.orderStatus).length;
  
  // Product Stock Metrics
  const inStockCount = products.filter(p => (p.stock !== undefined ? p.stock : 10) > 0).length;
  const outOfStockCount = products.filter(p => (p.stock !== undefined ? p.stock : 10) === 0).length;
  const lowStockCount = products.filter(p => {
    const s = p.stock !== undefined ? p.stock : 10;
    return s > 0 && s <= 5;
  }).length;

  const filteredOrders = orders.filter(o => {
    if (orderStatusFilter === "All") return true;
    return (o.orderStatus || "Pending") === orderStatusFilter;
  });

  const filteredUsers = users.filter(u => {
    if (userRoleFilter === "All") return true;
    return (u.role || "user") === userRoleFilter;
  });

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#000000", color: "#f5f5f5", fontFamily: "sans-serif" }}>
      <Sidebar />
      <main style={{ padding: "35px", flex: 1, marginLeft: "260px", boxSizing: "border-box", backgroundColor: "#000000" }}>
        
        {/* Header */}
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #222", paddingBottom: "20px", marginBottom: "25px" }}>
          <div>
            <span style={{ color: "#888", fontSize: "11px", letterSpacing: "2px", fontWeight: "700", textTransform: "uppercase" }}>
              NovaChic Enterprise Control
            </span>
            <h1 style={{ color: "#ffffff", margin: "4px 0 0 0", fontSize: "24px", fontWeight: "600" }}>Executive Admin Suite</h1>
          </div>
          <button 
            onClick={fetchData} 
            style={{ background: "#111", color: "#fff", border: "1px solid #333", padding: "8px 16px", borderRadius: "6px", cursor: "pointer", fontSize: "12px", fontWeight: "bold" }}
          >
            🔄 Sync Data
          </button>
        </header>

        {/* Executive KPI Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px", marginBottom: "30px" }}>
          <div style={{ background: "#111111", border: "1px solid #222222", padding: "20px", borderRadius: "8px" }}>
            <span style={{ color: "#888", fontSize: "12px" }}>Total Revenue</span>
            <h2 style={{ color: "#ffffff", margin: "8px 0 0 0", fontSize: "22px" }}>${totalRevenue.toFixed(2)}</h2>
          </div>
          <div style={{ background: "#111111", border: "1px solid #222222", padding: "20px", borderRadius: "8px" }}>
            <span style={{ color: "#888", fontSize: "12px" }}>Pending Orders</span>
            <h2 style={{ color: pendingOrdersCount > 0 ? "#eab308" : "#ffffff", margin: "8px 0 0 0", fontSize: "22px" }}>{pendingOrdersCount}</h2>
          </div>
          <div style={{ background: "#111111", border: "1px solid #222222", padding: "20px", borderRadius: "8px" }}>
            <span style={{ color: "#888", fontSize: "12px" }}>Inventory Status</span>
            <div style={{ display: "flex", gap: "12px", marginTop: "8px" }}>
              <div>
                <span style={{ fontSize: "10px", color: "#22c55e", display: "block" }}>IN STOCK</span>
                <span style={{ fontSize: "18px", fontWeight: "bold", color: "#ffffff" }}>{inStockCount}</span>
              </div>
              <div style={{ borderLeft: "1px solid #333", paddingLeft: "12px" }}>
                <span style={{ fontSize: "10px", color: "#ef4444", display: "block" }}>OUT OF STOCK</span>
                <span style={{ fontSize: "18px", fontWeight: "bold", color: outOfStockCount > 0 ? "#ef4444" : "#ffffff" }}>{outOfStockCount}</span>
              </div>
            </div>
          </div>
          <div style={{ background: "#111111", border: "1px solid #222222", padding: "20px", borderRadius: "8px" }}>
            <span style={{ color: "#888", fontSize: "12px" }}>Registered Users</span>
            <h2 style={{ color: "#3b82f6", margin: "8px 0 0 0", fontSize: "22px" }}>{users.length}</h2>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div style={{ display: "flex", gap: "10px", borderBottom: "1px solid #222", paddingBottom: "12px", marginBottom: "25px", flexWrap: "wrap" }}>
          {[
            { id: "overview", label: "📊 Overview" },
            { id: "orders", label: `📦 Orders (${orders.length})` },
            { id: "users", label: `👥 Users Database (${users.length})` },
            { id: "inventory", label: `⚠️ Inventory (${products.length})` }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: "8px 18px",
                borderRadius: "6px",
                border: "none",
                cursor: "pointer",
                fontSize: "13px",
                fontWeight: "600",
                background: activeTab === tab.id ? "#ffffff" : "#111111",
                color: activeTab === tab.id ? "#000000" : "#888888",
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <p style={{ color: "#888" }}>Syncing with database...</p>
        ) : (
          <>
            {/* OVERVIEW TAB */}
            {activeTab === "overview" && (
              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "20px" }}>
                <div style={{ background: "#111", padding: "20px", borderRadius: "8px", border: "1px solid #222" }}>
                  <h3 style={{ margin: "0 0 15px 0", fontSize: "16px", color: "#fff" }}>Recent Orders Needing Attention</h3>
                  {orders.filter(o => o.orderStatus === "Pending" || !o.orderStatus).slice(0, 5).map(o => (
                    <div key={o._id} style={{ display: "flex", justifyContent: "space-between", padding: "12px 0", borderBottom: "1px solid #1a1a1a" }}>
                      <div>
                        <div style={{ fontSize: "13px", fontWeight: "bold" }}>Order #{o._id.substring(0, 8)}...</div>
                        <div style={{ fontSize: "12px", color: "#666" }}>{o.user?.name || "Customer"}</div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: "13px", fontWeight: "bold" }}>${o.totalAmount?.toFixed(2)}</div>
                        <span style={{ fontSize: "10px", color: "#eab308" }}>Pending Approval</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div style={{ background: "#111", padding: "20px", borderRadius: "8px", border: "1px solid #222" }}>
                  <h3 style={{ margin: "0 0 15px 0", fontSize: "16px", color: "#fff" }}>Quick Health Check</h3>
                  <p style={{ fontSize: "13px", color: "#888" }}>Total Catalog Items: {products.length}</p>
                  <p style={{ fontSize: "13px", color: "#22c55e" }}>Available In Stock: {inStockCount}</p>
                  <p style={{ fontSize: "13px", color: "#eab308" }}>Low Stock (≤5): {lowStockCount}</p>
                  <p style={{ fontSize: "13px", color: "#ef4444" }}>Out of Stock: {outOfStockCount}</p>
                  <p style={{ fontSize: "13px", color: "#3b82f6", marginTop: "10px" }}>Registered Users: {users.length}</p>
                </div>
              </div>
            )}

            {/* ORDERS TAB */}
            {activeTab === "orders" && (
              <div style={{ background: "#111", padding: "20px", borderRadius: "8px", border: "1px solid #222" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "15px" }}>
                  <h3 style={{ margin: 0, fontSize: "16px" }}>Order Fulfillment Directory</h3>
                  <select 
                    value={orderStatusFilter} 
                    onChange={e => setOrderStatusFilter(e.target.value)}
                    style={{ background: "#000", color: "#fff", border: "1px solid #333", padding: "6px 12px", borderRadius: "4px" }}
                  >
                    <option value="All">All Statuses</option>
                    <option value="Pending">Pending</option>
                    <option value="Packed">Packed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
                {filteredOrders.length === 0 ? (
                  <p style={{ color: "#666" }}>No orders match this filter.</p>
                ) : (
                  filteredOrders.map(order => (
                    <div key={order._id} style={{ background: "#0a0a0a", border: "1px solid #1e1e1e", padding: "16px", borderRadius: "6px", marginBottom: "12px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <div>
                          <strong>Order #{order._id}</strong>
                          <div style={{ fontSize: "12px", color: "#888", marginTop: "4px" }}>
                            Customer: {order.user?.name} | {order.user?.email || order.user?.contact}
                          </div>
                          <div style={{ fontSize: "11px", color: "#666", marginTop: "2px" }}>
                            Ship to: {order.user?.address || "Address provided at checkout"}
                          </div>
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <span style={{ fontSize: "11px", padding: "3px 8px", borderRadius: "4px", background: order.orderStatus === "Cancelled" ? "#311" : "#131", color: order.orderStatus === "Cancelled" ? "#f87171" : "#4ade80" }}>
                            {order.orderStatus || "Pending"}
                          </span>
                          <div style={{ marginTop: "4px", fontWeight: "bold" }}>${order.totalAmount?.toFixed(2)}</div>
                        </div>
                      </div>
                      {(!order.orderStatus || order.orderStatus === "Pending") && (
                        <div style={{ marginTop: "12px", display: "flex", gap: "8px" }}>
                          <button onClick={() => handleOrderStatus(order._id, "pack", "Order accepted and packed!")} style={{ background: "#fff", color: "#000", border: "none", padding: "6px 12px", borderRadius: "4px", cursor: "pointer", fontWeight: "bold", fontSize: "11px" }}>✔ Accept & Pack</button>
                          <button onClick={() => handleOrderStatus(order._id, "cancel", "Order rejected / Out of stock.")} style={{ background: "#222", color: "#f87171", border: "1px solid #444", padding: "6px 12px", borderRadius: "4px", cursor: "pointer", fontSize: "11px" }}>✖ Reject / Out of Stock</button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* USERS DATABASE TAB */}
            {activeTab === "users" && (
              <div style={{ background: "#111", padding: "20px", borderRadius: "8px", border: "1px solid #222" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "15px" }}>
                  <h3 style={{ margin: 0, fontSize: "16px" }}>Registered Database Users</h3>
                  <select value={userRoleFilter} onChange={e => setUserRoleFilter(e.target.value)} style={{ background: "#000", color: "#fff", border: "1px solid #333", padding: "6px 12px", borderRadius: "4px" }}>
                    <option value="All">All Roles</option>
                    <option value="admin">Admins</option>
                    <option value="user">Customers</option>
                  </select>
                </div>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid #222", color: "#888", textAlign: "left" }}>
                      <th style={{ padding: "10px" }}>Name</th>
                      <th style={{ padding: "10px" }}>Username / Email</th>
                      <th style={{ padding: "10px" }}>Role</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map(u => (
                      <tr key={u._id} style={{ borderBottom: "1px solid #1a1a1a" }}>
                        <td style={{ padding: "10px" }}>{u.name}</td>
                        <td style={{ padding: "10px" }}>{u.email || u.username}</td>
                        <td style={{ padding: "10px" }}><span style={{ color: u.role === "admin" ? "#eab308" : "#888" }}>{u.role || "user"}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* INVENTORY TAB */}
            {activeTab === "inventory" && (
              <div style={{ background: "#111", padding: "20px", borderRadius: "8px", border: "1px solid #222" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "15px" }}>
                  <h3 style={{ margin: 0, fontSize: "16px" }}>Product Inventory Tracking</h3>
                  <div style={{ fontSize: "12px", color: "#888" }}>
                    <span style={{ color: "#22c55e", marginRight: "12px" }}>✔ In Stock: {inStockCount}</span>
                    <span style={{ color: "#ef4444" }}>❌ Out of Stock: {outOfStockCount}</span>
                  </div>
                </div>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid #222", color: "#888", textAlign: "left" }}>
                      <th style={{ padding: "10px" }}>Product Name</th>
                      <th style={{ padding: "10px" }}>Price</th>
                      <th style={{ padding: "10px" }}>Stock Units</th>
                      <th style={{ padding: "10px" }}>Status Badge</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map(p => {
                      const stock = p.stock !== undefined ? p.stock : 10;
                      return (
                        <tr key={p._id} style={{ borderBottom: "1px solid #1a1a1a" }}>
                          <td style={{ padding: "10px" }}>{p.name || p.title}</td>
                          <td style={{ padding: "10px" }}>${p.price}</td>
                          <td style={{ padding: "10px" }}>{stock} units</td>
                          <td style={{ padding: "10px" }}>
                            <span style={{ color: stock === 0 ? "#ef4444" : stock <= 5 ? "#eab308" : "#22c55e" }}>
                              {stock === 0 ? "Out of Stock ❌" : stock <= 5 ? "Low Stock ⚠️" : "In Stock ✔"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
        <CustomerChatWidget />
      </main>
    </div>
  );
}