import { useState, useEffect, useCallback } from "react";
import Sidebar from "../components/Sidebar";
import { BACKEND_URL } from "../config.js";

function readProfileFromStorage() {
  let parsedUser = {};
  try {
    const raw = localStorage.getItem("user");
    parsedUser = raw ? JSON.parse(raw) : {};
  } catch {
    parsedUser = {};
  }

  const savedUsername =
    localStorage.getItem("username") || parsedUser.username || "";
  const savedName =
    parsedUser.name ||
    parsedUser.fullName ||
    localStorage.getItem("name") ||
    savedUsername ||
    "";
  const savedEmail =
    parsedUser.email || localStorage.getItem("email") || "";
  const savedPhone =
    parsedUser.phone ||
    parsedUser.contact ||
    parsedUser.phoneNumber ||
    localStorage.getItem("phone") ||
    "";
  const savedAddress =
    parsedUser.address || localStorage.getItem("address") || "";
  const savedCity = parsedUser.city || localStorage.getItem("city") || "";
  const savedRole =
    localStorage.getItem("role") || parsedUser.role || "Customer";

  return {
    username: savedUsername,
    name: savedName,
    email: savedEmail,
    phone: savedPhone,
    address: savedAddress,
    city: savedCity,
    role: savedRole,
  };
}

export default function Profile() {
  const [profile, setProfile] = useState(readProfileFromStorage);

  const syncFromStorage = useCallback(() => {
    setProfile(readProfileFromStorage());
  }, []);

  useEffect(() => {
    syncFromStorage();
    window.addEventListener("storage", syncFromStorage);

    const token = localStorage.getItem("token");
    if (!token) {
      return () => window.removeEventListener("storage", syncFromStorage);
    }

    let cancelled = false;

    async function loadUserFromApi() {
      const endpoints = [
        `${BACKEND_URL}/api/auth/me`,
        `${BACKEND_URL}/api/users/profile`,
      ];

      for (const url of endpoints) {
        try {
          const res = await fetch(url, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!res.ok) continue;

          const data = await res.json();
          const u = data?.user || data?.data || data;
          if (!u || typeof u !== "object") continue;

          if (cancelled) return;

          setProfile((prev) => {
            const nextUsername = u.username || prev.username;
            const nextName = u.name || u.fullName || prev.name || nextUsername;
            const nextEmail = u.email || prev.email;
            const nextPhone = u.phone || u.contact || u.phoneNumber || prev.phone;
            const nextAddress = u.address || prev.address;
            const nextCity = u.city || prev.city;
            const nextRole = u.role || prev.role;

            const merged = {
              username: nextUsername,
              name: nextName,
              email: nextEmail,
              phone: nextPhone,
              address: nextAddress,
              city: nextCity,
              role: nextRole,
            };

            localStorage.setItem("user", JSON.stringify(merged));
            if (nextUsername) localStorage.setItem("username", nextUsername);
            if (nextName) localStorage.setItem("name", nextName);
            if (nextEmail) localStorage.setItem("email", nextEmail);
            if (nextPhone) localStorage.setItem("phone", nextPhone);
            if (nextAddress) localStorage.setItem("address", nextAddress);
            if (nextCity) localStorage.setItem("city", nextCity);
            if (nextRole) localStorage.setItem("role", nextRole);

            return merged;
          });
          break;
        } catch {
          // Try next fallback endpoint
        }
      }
    }

    loadUserFromApi();

    return () => {
      cancelled = true;
      window.removeEventListener("storage", syncFromStorage);
    };
  }, [syncFromStorage]);

  return (
    <div
      style={{
        display: "flex",
        minHeight: "100vh",
        width: "100%",
        maxWidth: "100%",
        overflowX: "hidden",
        backgroundColor: "#000000",
        color: "#ffffff",
        fontFamily: "sans-serif",
        boxSizing: "border-box",
      }}
    >
      <Sidebar />

      <main
        style={{
          flex: 1,
          minWidth: 0,
          marginLeft: "260px",
          width: "calc(100% - 260px)",
          maxWidth: "100%",
          padding: "35px",
          backgroundColor: "#000000",
          color: "#ffffff",
          boxSizing: "border-box",
          overflowX: "hidden",
        }}
      >
        <header
          style={{
            borderBottom: "1px solid #222222",
            paddingBottom: "20px",
            marginBottom: "25px",
          }}
        >
          <div
            style={{
              color: "#888888",
              fontSize: "11px",
              letterSpacing: "2px",
              fontWeight: 700,
              textTransform: "uppercase",
            }}
          >
            Account Details
          </div>
          <h2
            style={{
              color: "#ffffff",
              margin: "4px 0 0 0",
              fontSize: "24px",
              fontWeight: 600,
            }}
          >
            My Profile
          </h2>
        </header>

        <div
          style={{
            backgroundColor: "#111111",
            color: "#ffffff",
            border: "1px solid #27272a",
            borderRadius: "8px",
            padding: "24px",
            width: "100%",
            maxWidth: "640px",
            display: "grid",
            gap: "16px",
            boxSizing: "border-box",
          }}
        >
          <div>
            <small
              style={{
                color: "#a1a1aa",
                display: "block",
                marginBottom: "4px",
                fontSize: "12px",
              }}
            >
              Full Name
            </small>
            <div style={{ fontSize: "16px", fontWeight: 700, color: "#ffffff" }}>
              {profile.name || "Not provided"}
            </div>
          </div>

          <div>
            <small
              style={{
                color: "#a1a1aa",
                display: "block",
                marginBottom: "4px",
                fontSize: "12px",
              }}
            >
              Username
            </small>
            <div style={{ fontSize: "15px", fontWeight: 600, color: "#e4e4e7" }}>
              {profile.username || "Not provided"}
            </div>
          </div>

          <div>
            <small
              style={{
                color: "#a1a1aa",
                display: "block",
                marginBottom: "4px",
                fontSize: "12px",
              }}
            >
              Email Address
            </small>
            <div style={{ fontSize: "16px", fontWeight: 700, color: "#ffffff" }}>
              {profile.email || "Not provided"}
            </div>
          </div>

          <div>
            <small
              style={{
                color: "#a1a1aa",
                display: "block",
                marginBottom: "4px",
                fontSize: "12px",
              }}
            >
              Phone / Contact
            </small>
            <div style={{ fontSize: "16px", fontWeight: 700, color: "#ffffff" }}>
              {profile.phone || "Not provided"}
            </div>
          </div>

          <div>
            <small
              style={{
                color: "#a1a1aa",
                display: "block",
                marginBottom: "4px",
                fontSize: "12px",
              }}
            >
              Address &amp; City
            </small>
            <div style={{ fontSize: "16px", fontWeight: 700, color: "#ffffff" }}>
              {[profile.address, profile.city].filter(Boolean).join(", ") ||
                "Not provided"}
            </div>
          </div>

          <div>
            <small
              style={{
                color: "#a1a1aa",
                display: "block",
                marginBottom: "4px",
                fontSize: "12px",
              }}
            >
              Account Role
            </small>
            <div style={{ fontSize: "14px", fontWeight: 600, color: "#d4d4d8" }}>
              {profile.role}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}