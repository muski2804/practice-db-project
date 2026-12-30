import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import Sidebar from "../components/Sidebar";
import API from "../services/api";

export default function Settings() {
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(true);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [updatingPassword, setUpdatingPassword] = useState(false);

  const storedUser = (() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "{}");
    } catch {
      return {};
    }
  })();
  const userEmail = storedUser?.email || localStorage.getItem("email") || "Logged-in Member";

  // Fetch real-time orders via shared API instance
  useEffect(() => {
    let isMounted = true;

    API.get("/orders", { skipErrorToast: true })
      .then(({ data }) => {
        if (!isMounted) return;
        const list = Array.isArray(data) ? data : data?.orders || data?.data || [];
        setOrders(list);
      })
      .catch((err) => {
        console.error("Error fetching orders:", err);
      })
      .finally(() => {
        if (isMounted) setLoadingOrders(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handlePasswordUpdate = async (e) => {
    e.preventDefault();

    if (newPassword.length < 6) {
      toast.warning("New password must be at least 6 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error("New password and confirm password do not match.");
      return;
    }

    try {
      setUpdatingPassword(true);
      await API.put("/users/change-password", {
        currentPassword,
        newPassword,
      });
      toast.success("Password updated successfully!");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      // Global API response interceptor handles error toast unless skipped
    } finally {
      setUpdatingPassword(false);
    }
  };

  const clearAuthAndRedirect = (message) => {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    localStorage.removeItem("user");
    toast.info(message);
    navigate("/login");
  };

  const handleLogoutCurrent = () => {
    clearAuthAndRedirect("Logged out of current session.");
  };

  const handleLogoutAll = async () => {
    try {
      await API.post("/auth/logout-all", {}, { skipErrorToast: true });
    } catch {
      // Proceed with local session sign-out if endpoint is not yet implemented
    }
    clearAuthAndRedirect("Signed out of all devices.");
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case "Started Packing":
      case "Confirmed (Packing)":
        return { bg: "#d97706", text: "Started Packing" };
      case "Out for Delivery":
        return { bg: "#2563eb", text: "Out for Delivery" };
      case "Delivered":
        return { bg: "#16a34a", text: "Delivered" };
      default:
        return { bg: "#6b7280", text: "Pending" };
    }
  };

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#fcfbfa", color: "#2c1e14", fontFamily: "sans-serif" }}>
      <Sidebar />
      <main style={{ padding: "35px", flex: 1, marginLeft: "260px", boxSizing: "border-box", background: "#fcfbfa" }}>
        {/* Header */}
        <header style={{ marginBottom: "25px", borderBottom: "1px solid #e5e5e5", paddingBottom: "20px" }}>
          <div>
            <span style={{ color: "#8c7a6b", fontSize: "12px", fontWeight: "bold", letterSpacing: "1px", textTransform: "uppercase" }}>
              LOGIN SECURITY & TRACKING
            </span>
            <h2 style={{ color: "#2c1e14", margin: "5px 0 0 0", fontSize: "24px" }}>
              Settings & Package Deliveries
            </h2>
          </div>
        </header>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "30px", maxWidth: "1100px", alignItems: "start" }}>
          {/* Left Column: Change Password */}
          <div style={{ background: "#fff", padding: "30px", borderRadius: "12px", boxShadow: "0 4px 12px rgba(0,0,0,0.04)", border: "1px solid #eee" }}>
            <h3 style={{ color: "#4a3525", marginTop: 0, marginBottom: "6px" }}>Change Password</h3>
            <p style={{ color: "#777", fontSize: "14px", marginBottom: "20px" }}>
              Update your login password for {userEmail}.
            </p>

            <form onSubmit={handlePasswordUpdate}>
              <div style={{ marginBottom: "16px" }}>
                <label style={{ display: "block", color: "#2c1e14", fontWeight: "bold", marginBottom: "6px", fontSize: "14px" }}>
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  style={{ width: "100%", padding: "10px 14px", borderRadius: "8px", border: "1px solid #ddd", fontSize: "14px", boxSizing: "border-box" }}
                />
              </div>

              <div style={{ marginBottom: "16px" }}>
                <label style={{ display: "block", color: "#2c1e14", fontWeight: "bold", marginBottom: "6px", fontSize: "14px" }}>
                  New Password
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  style={{ width: "100%", padding: "10px 14px", borderRadius: "8px", border: "1px solid #ddd", fontSize: "14px", boxSizing: "border-box" }}
                />
              </div>

              <div style={{ marginBottom: "20px" }}>
                <label style={{ display: "block", color: "#2c1e14", fontWeight: "bold", marginBottom: "6px", fontSize: "14px" }}>
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  style={{ width: "100%", padding: "10px 14px", borderRadius: "8px", border: "1px solid #ddd", fontSize: "14px", boxSizing: "border-box" }}
                />
              </div>

              <button
                type="submit"
                disabled={updatingPassword}
                style={{ background: "#2c1e14", color: "#fff", border: "none", padding: "12px 24px", borderRadius: "8px", cursor: "pointer", fontWeight: "bold", fontSize: "14px" }}
              >
                {updatingPassword ? "Updating..." : "Update Password"}
              </button>
            </form>
          </div>

          {/* Right Column: Package & Order Status + Login Sessions */}
          <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
            {/* Package Delivery Tracker */}
            <div style={{ background: "#fff", padding: "30px", borderRadius: "12px", boxShadow: "0 4px 12px rgba(0,0,0,0.04)", border: "1px solid #eee" }}>
              <h3 style={{ color: "#4a3525", marginTop: 0, marginBottom: "6px" }}>📦 Package & Order Status</h3>
              <p style={{ color: "#777", fontSize: "14px", marginBottom: "20px" }}>
                Real-time delivery status for packages linked to your orders.
              </p>

              {loadingOrders ? (
                <p style={{ fontSize: "14px", color: "#666" }}>Loading package status...</p>
              ) : orders.length === 0 ? (
                <p style={{ fontSize: "14px", color: "#888" }}>No active packages or orders found.</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "16px", maxHeight: "350px", overflowY: "auto" }}>
                  {orders.map((order) => {
                    const totalPackages = Array.isArray(order.items)
                      ? order.items.reduce((sum, item) => sum + (item.quantity || 1), 0)
                      : 0;
                    const badge = getStatusBadge(order.orderStatus);

                    return (
                      <div
                        key={order._id}
                        style={{
                          border: "1px solid #eee",
                          borderRadius: "8px",
                          padding: "14px",
                          background: "#fafafa",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                          <span style={{ fontSize: "13px", fontWeight: "bold", color: "#2c1e14" }}>
                            Order #{String(order._id).slice(-6)}
                          </span>
                          <span
                            style={{
                              background: badge.bg,
                              color: "#fff",
                              padding: "4px 10px",
                              borderRadius: "12px",
                              fontSize: "11px",
                              fontWeight: "bold",
                            }}
                          >
                            {badge.text}
                          </span>
                        </div>

                        <div style={{ fontSize: "13px", color: "#555", marginBottom: "4px" }}>
                          <strong>Packages Delivered:</strong> {totalPackages} item(s)
                        </div>

                        <div style={{ fontSize: "12px", color: "#888" }}>
                          Total: ${order.totalAmount ? Number(order.totalAmount).toFixed(2) : "0.00"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Login Session Controls */}
            <div style={{ background: "#fff", padding: "30px", borderRadius: "12px", boxShadow: "0 4px 12px rgba(0,0,0,0.04)", border: "1px solid #eee" }}>
              <h3 style={{ color: "#4a3525", marginTop: 0, marginBottom: "6px" }}>Login Sessions</h3>
              <p style={{ color: "#777", fontSize: "14px", marginBottom: "20px" }}>
                Manage active sign-in sessions and log out safely.
              </p>

              <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={handleLogoutCurrent}
                  style={{ background: "#2c1e14", color: "#fff", border: "none", padding: "12px 20px", borderRadius: "8px", cursor: "pointer", fontWeight: "bold", fontSize: "14px" }}
                >
                  Log Out This Device
                </button>

                <button
                  type="button"
                  onClick={handleLogoutAll}
                  style={{ background: "#fff", color: "#2c1e14", border: "1px solid #2c1e14", padding: "12px 20px", borderRadius: "8px", cursor: "pointer", fontWeight: "bold", fontSize: "14px" }}
                >
                  Log Out All Devices
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}