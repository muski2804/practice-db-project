import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import Sidebar from "../../components/Sidebar";
import { BACKEND_URL } from "../../config.js";

const API_BASE = `${BACKEND_URL}/api/complaints`;

const DEMO_COMPLAINTS = [
  {
    _id: "c1",
    name: "Annie",
    email: "annie789@gmail.com",
    subject: "Order Approval Inquiry",
    message: "Please confirm when my order will be accepted and packed.",
    status: "Pending",
    isReadByAdmin: true,
  },
  {
    _id: "c2",
    name: "Anaya Fatima",
    email: "anaya@novachic.com",
    subject: "Delivery Timeline",
    message: "Requesting express shipping confirmation for my order.",
    status: "Pending",
    isReadByAdmin: true,
  },
];

export default function Complaints() {
  const [complaints, setComplaints] = useState(DEMO_COMPLAINTS);
  const [loading, setLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState(null);

  const knownIdsRef = useRef(null);
  const markingReadRef = useRef(false);
  const hasShownFetchErrorRef = useRef(false);

  const headers = useMemo(() => {
    const token = localStorage.getItem("token");
    return {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    };
  }, []);

  const fetchComplaints = useCallback(
    async ({ silent = false } = {}) => {
      try {
        const res = await fetch(API_BASE, { headers });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const data = await res.json();
        const list = Array.isArray(data.complaints)
          ? data.complaints
          : Array.isArray(data)
            ? data
            : [];

        const currentIds = new Set(list.map((item) => item._id));
        if (knownIdsRef.current) {
          const incoming = list.filter(
            (item) => !knownIdsRef.current.has(item._id) && !item.isReadByAdmin
          );
          incoming.slice(0, 3).forEach((item) => {
            toast.info(
              `New complaint from ${item.name}: ${item.subject || "Support ticket"}`
            );
          });
        }
        knownIdsRef.current = currentIds;

        setComplaints(list.map((item) => ({ ...item, isReadByAdmin: true })));

        if (data.unreadCount > 0 && !markingReadRef.current) {
          markingReadRef.current = true;
          try {
            await fetch(`${API_BASE}/mark-read`, {
              method: "PATCH",
              headers,
            });
          } finally {
            markingReadRef.current = false;
          }
        }

        window.dispatchEvent(
          new CustomEvent("complaints:updated", { detail: { unreadCount: 0 } })
        );
        hasShownFetchErrorRef.current = false;
      } catch (err) {
        if (!silent && !hasShownFetchErrorRef.current) {
          toast.error("Could not sync complaints from server. Showing cached tickets.");
          hasShownFetchErrorRef.current = true;
        }
      } finally {
        setLoading(false);
      }
    },
    [headers]
  );

  useEffect(() => {
    fetchComplaints();
    const interval = setInterval(() => {
      fetchComplaints({ silent: true });
    }, 10000);
    return () => clearInterval(interval);
  }, [fetchComplaints]);

  const handleResolve = async (id) => {
    const previous = complaints;
    setResolvingId(id);

    setComplaints((prev) =>
      prev.map((c) => (c._id === id ? { ...c, status: "Resolved", isReadByAdmin: true } : c))
    );

    try {
      let res = await fetch(`${API_BASE}/${id}/resolve`, {
        method: "PATCH",
        headers,
      });

      if (res.status === 404) {
        res = await fetch(`${API_BASE}/${id}/status`, {
          method: "PATCH",
          headers,
          body: JSON.stringify({ status: "Resolved" }),
        });
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      toast.success("Complaint marked as resolved.");
      window.dispatchEvent(new Event("complaints:updated"));
    } catch (err) {
      setComplaints(previous);
      toast.error("Failed to mark complaint as resolved.");
    } finally {
      setResolvingId(null);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        minHeight: "100vh",
        background: "#000000",
        color: "#f5f5f5",
        fontFamily: "sans-serif",
      }}
    >
      <Sidebar />
      <main
        style={{
          flex: 1,
          marginLeft: "260px",
          padding: "35px",
          boxSizing: "border-box",
          backgroundColor: "#000000",
        }}
      >
        <header
          style={{
            borderBottom: "1px solid #222",
            paddingBottom: "20px",
            marginBottom: "25px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
          }}
        >
          <div>
            <span
              style={{
                color: "#888",
                fontSize: "11px",
                letterSpacing: "2px",
                fontWeight: "700",
                textTransform: "uppercase",
              }}
            >
              Member Support Desk
            </span>
            <h1 style={{ color: "#fff", margin: "4px 0 0 0", fontSize: "24px" }}>
              Customer Complaints ({complaints.length})
            </h1>
          </div>

          <button
            onClick={() => fetchComplaints()}
            style={{
              background: "#161616",
              color: "#fff",
              border: "1px solid #333",
              padding: "8px 14px",
              borderRadius: "5px",
              fontSize: "12px",
              cursor: "pointer",
            }}
          >
            Refresh
          </button>
        </header>

        {loading ? (
          <p style={{ color: "#888", fontSize: "14px" }}>Loading complaints...</p>
        ) : complaints.length === 0 ? (
          <p style={{ color: "#888", fontSize: "14px" }}>No customer complaints found.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            {complaints.map((item) => (
              <div
                key={item._id}
                style={{
                  background: "#111111",
                  border: "1px solid #222222",
                  padding: "20px",
                  borderRadius: "8px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "16px",
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                    <strong style={{ fontSize: "15px", color: "#fff" }}>{item.name}</strong>
                    <span style={{ fontSize: "12px", color: "#777" }}>({item.email})</span>
                    {item.subject && (
                      <span
                        style={{
                          fontSize: "11px",
                          color: "#d4d4d4",
                          background: "#1f1f1f",
                          border: "1px solid #333",
                          padding: "2px 8px",
                          borderRadius: "999px",
                        }}
                      >
                        {item.subject}
                      </span>
                    )}
                    <span
                      style={{
                        fontSize: "11px",
                        color: item.status === "Resolved" ? "#4ade80" : "#facc15",
                        background:
                          item.status === "Resolved"
                            ? "rgba(34,197,94,0.12)"
                            : "rgba(250,204,21,0.12)",
                        padding: "2px 8px",
                        borderRadius: "999px",
                      }}
                    >
                      {item.status || "Pending"}
                    </span>
                  </div>
                  <p style={{ fontSize: "13px", color: "#ccc", margin: "8px 0 0 0" }}>
                    {item.message}
                  </p>
                </div>

                <div>
                  {item.status === "Resolved" ? (
                    <span
                      style={{
                        background: "rgba(34,197,94,0.15)",
                        color: "#4ade80",
                        padding: "6px 12px",
                        borderRadius: "4px",
                        fontSize: "12px",
                        fontWeight: "bold",
                        whiteSpace: "nowrap",
                      }}
                    >
                      Resolved
                    </span>
                  ) : (
                    <button
                      disabled={resolvingId === item._id}
                      onClick={() => handleResolve(item._id)}
                      style={{
                        background: "#ffffff",
                        color: "#000000",
                        border: "none",
                        padding: "8px 14px",
                        borderRadius: "5px",
                        fontWeight: "bold",
                        fontSize: "12px",
                        cursor: resolvingId === item._id ? "not-allowed" : "pointer",
                        opacity: resolvingId === item._id ? 0.6 : 1,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {resolvingId === item._id ? "Saving..." : "Mark Resolved"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}