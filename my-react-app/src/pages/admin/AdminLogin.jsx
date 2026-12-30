import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BACKEND_URL } from "../../config.js";

export default function AdminLogin() {
  const [formData, setFormData] = useState({ username: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleAdminLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      // Enforce server-side admin username pattern check (adm_sec_...)
      const adminPattern = /^adm_sec_[a-z0-9]{6,}$/;
      if (!adminPattern.test(formData.username)) {
        throw new Error("Invalid Administrator Username format. Must start with 'adm_sec_'.");
      }

      const response = await fetch(`${BACKEND_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (!response.ok || data.role !== "admin") {
        throw new Error(data.message || "Access Denied: Not authorized as Administrator.");
      }

      // Save token and role
      localStorage.setItem("token", data.token);
      localStorage.setItem("role", data.role);

      alert("Admin Login Successful!");
      navigate("/admin/dashboard");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100vh", background: "#fcfbfa" }}>
      <div className="content-card" style={{ background: "#fff", padding: "40px", borderRadius: "12px", width: "400px", boxShadow: "0 4px 12px rgba(0,0,0,0.05)" }}>
        <h2 style={{ color: "#2c1e14", marginBottom: "8px" }}>Admin Portal Login</h2>
        <p style={{ color: "#777", fontSize: "13px", marginBottom: "20px" }}>Restricted access for NovaChic administrators.</p>

        {error && <div style={{ background: "#fee", color: "#c00", padding: "10px", borderRadius: "6px", marginBottom: "15px", fontSize: "13px" }}>{error}</div>}

        <form onSubmit={handleAdminLogin}>
          <div style={{ marginBottom: "15px" }}>
            <label style={{ display: "block", fontSize: "13px", fontWeight: "bold", marginBottom: "5px" }}>Admin Username</label>
            <input
              type="text"
              name="username"
              required
              placeholder="adm_sec_admin123"
              value={formData.username}
              onChange={handleChange}
              style={{ width: "100%", padding: "10px", borderRadius: "6px", border: "1px solid #ddd" }}
            />
          </div>

          <div style={{ marginBottom: "20px" }}>
            <label style={{ display: "block", fontSize: "13px", fontWeight: "bold", marginBottom: "5px" }}>Password</label>
            <input
              type="password"
              name="password"
              required
              placeholder="••••••••"
              value={formData.password}
              onChange={handleChange}
              style={{ width: "100%", padding: "10px", borderRadius: "6px", border: "1px solid #ddd" }}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{ width: "100%", padding: "12px", background: "#2c1e14", color: "#fff", border: "none", borderRadius: "6px", fontWeight: "bold", cursor: "pointer" }}
          >
            {loading ? "Authenticating..." : "Access Admin Dashboard"}
          </button>
        </form>
      </div>
    </div>
  );
}