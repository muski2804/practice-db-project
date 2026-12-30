import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BACKEND_URL } from "../config.js";

const API_BASE = BACKEND_URL;

function stripStars(text = "") {
  return String(text || "")
    .replace(/\n*\s*Sources?:\s*[\s\S]*$/i, "")
    .replace(/\s*\[Source\s+\d+\]/gi, "")
    .replace(/\*\*([\s\S]*?)\*\*/g, "$1")
    .replace(/(^|[\s(])\*+([^*]+?)\*+(?=[\s).,!?:;]|$)/g, "$1$2")
    .replace(/^\s*\*+\s*/gm, "")
    .replace(/\s*\*+\s*$/gm, "")
    .replace(/\*+/g, "")
    .trim();
}

function readStorage(key) {
  return localStorage.getItem(key) || sessionStorage.getItem(key) || "";
}

function sanitizeErrorText(raw = "", status = "") {
  const clean = stripStars(raw);
  if (!clean) {
    return status ? `Request failed (HTTP ${status}).` : "Request failed.";
  }
  if (/\b(log\s*in|sign\s*in|login\s+required|unauthorized|401)\b/i.test(clean)) {
    return status
      ? `Chat service returned HTTP ${status}: ${clean}`
      : `Chat service error: ${clean}`;
  }
  return clean;
}

function getAuthSession() {
  const tokenKeys = ["token", "authToken", "accessToken", "jwt", "adminToken"];
  let token = "";
  for (const k of tokenKeys) {
    const val = readStorage(k).trim().replace(/^Bearer\s+/i, "");
    if (val) {
      token = val;
      break;
    }
  }

  let parsedUser = null;
  try {
    const raw = readStorage("user");
    parsedUser = raw ? JSON.parse(raw) : null;
  } catch {
    parsedUser = null;
  }

  if (!token && parsedUser?.token) {
    token = String(parsedUser.token).trim().replace(/^Bearer\s+/i, "");
  }

  const userId = String(
    parsedUser?._id || parsedUser?.id || readStorage("userId") || ""
  ).trim();

  const userEmail = String(
    parsedUser?.email || readStorage("email") || ""
  )
    .trim()
    .toLowerCase();

  const role = String(
    readStorage("role") || parsedUser?.role || ""
  ).toLowerCase();

  return { token, userId, userEmail, isAdmin: role === "admin" };
}

function normalizeSessions(data) {
  const list = Array.isArray(data?.sessions)
    ? data.sessions
    : Array.isArray(data?.chats)
      ? data.chats
      : Array.isArray(data?.history)
        ? data.history
        : Array.isArray(data?.data)
          ? data.data
          : Array.isArray(data)
            ? data
            : [];

  return list
    .map((s) => {
      const id = String(s?.sessionId || s?._id || s?.id || "").trim();
      if (!id) return null;
      const rawTitle =
        s?.title ||
        s?.preview ||
        s?.lastMessage ||
        s?.messages?.[0]?.content?.slice(0, 40) ||
        s?.messages?.[0]?.text?.slice(0, 40) ||
        "Saved Chat";
      return {
        _id: id,
        sessionId: id,
        title: stripStars(rawTitle) || "Saved Chat",
        messageCount:
          s?.messageCount ??
          (Array.isArray(s?.messages) ? s.messages.length : undefined),
        updatedAt: s?.lastMessageAt || s?.updatedAt || s?.createdAt || "",
      };
    })
    .filter(Boolean);
}

function normalizeMessages(data) {
  const raw = Array.isArray(data?.messages)
    ? data.messages
    : Array.isArray(data?.history)
      ? data.history
      : Array.isArray(data?.data)
        ? data.data
        : [];

  return raw.map((m) => {
    const role = m?.role || "assistant";
    const rawText = m?.content || m?.text || m?.message || "";
    return {
      role,
      text: role === "assistant" ? stripStars(rawText) : rawText,
      sources: Array.isArray(m?.sources) ? m.sources : [],
      products: Array.isArray(m?.products) ? m.products : [],
    };
  });
}

export default function RagChatWidget({ sidebar = null }) {
  const navigate = useNavigate();
  const { token, userId, userEmail, isAdmin } = useMemo(
    () => getAuthSession(),
    []
  );

  const scopePrefix = isAdmin ? "admin" : "user";
  const storageKey = `rag_session_id_${scopePrefix}_${userId || userEmail || "guest"}`;
  const sessionsEndpoint = isAdmin
    ? `${API_BASE}/api/rag/sessions`
    : `${API_BASE}/api/rag/my-sessions`;
  // Memoized: a new function on every render made loadThread change every
  // render, which re-ran the history effect in an endless fetch loop.
  const sessionThreadEndpoint = useCallback(
    (id) =>
      isAdmin
        ? `${API_BASE}/api/rag/sessions/${encodeURIComponent(id)}`
        : `${API_BASE}/api/rag/my-sessions/${encodeURIComponent(id)}`,
    [isAdmin]
  );

  const [sessions, setSessions] = useState([]);
  const [sessionId, setSessionId] = useState("");
  const [inputText, setInputText] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth : 1440
  );

  const messagesEndRef = useRef(null);

  const isCompact = viewportWidth <= 1100;
  const isMobile = viewportWidth <= 780;

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, loading]);

  const authHeaders = useMemo(
    () => ({
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }),
    [token]
  );

  const loadThread = useCallback(
    async (targetSessionId) => {
      if (!targetSessionId) return;
      setSessionId(targetSessionId);
      localStorage.setItem(storageKey, targetSessionId);
      setHistoryDrawerOpen(false);

      if (!token) {
        setMessages([]);
        return;
      }

      try {
        const res = await fetch(sessionThreadEndpoint(targetSessionId), {
          headers: authHeaders,
          credentials: "include",
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          setHistoryError(
            sanitizeErrorText(
              errData?.error || errData?.message || `HTTP ${res.status}`,
              res.status
            )
          );
          return;
        }
        const data = await res.json();
        setMessages(normalizeMessages(data));
      } catch (err) {
        setHistoryError(
          sanitizeErrorText(
            err?.message || "Could not restore saved chat messages."
          )
        );
      }
    },
    [authHeaders, sessionThreadEndpoint, storageKey, token]
  );

  const fetchSessions = useCallback(async () => {
    if (!token) return [];
    const res = await fetch(sessionsEndpoint, {
      headers: authHeaders,
      credentials: "include",
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const err = new Error(
        errData?.error || errData?.message || `HTTP ${res.status}`
      );
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    const list = normalizeSessions(data);
    setSessions(list);
    return list;
  }, [authHeaders, sessionsEndpoint, token]);

  useEffect(() => {
    let cancelled = false;
    setHistoryError("");

    const savedId = localStorage.getItem(storageKey);

    (async () => {
      if (!token) {
        const guestId = savedId || `guest_${crypto.randomUUID()}`;
        localStorage.setItem(storageKey, guestId);
        if (!cancelled) {
          setSessionId(guestId);
          setSessions([]);
          setMessages([]);
        }
        return;
      }

      setLoadingHistory(true);
      try {
        const list = await fetchSessions();
        if (cancelled) return;
        const activeId =
          savedId ||
          list[0]?._id ||
          `${scopePrefix}_${userId || "me"}_${Date.now()}`;
        await loadThread(activeId);
      } catch (err) {
        if (!cancelled) {
          setHistoryError(
            sanitizeErrorText(
              err?.message || "Failed to load saved chat history.",
              err?.status
            )
          );
        }
      } finally {
        if (!cancelled) setLoadingHistory(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fetchSessions, loadThread, scopePrefix, storageKey, token, userId]);

  function startNewChat() {
    const id = `${userId ? `${scopePrefix}_${userId}` : "guest"}_${crypto.randomUUID()}`;
    localStorage.setItem(storageKey, id);
    setSessionId(id);
    setMessages([]);
    setHistoryError("");
    setHistoryDrawerOpen(false);
  }

  async function handleSend(e) {
    e.preventDefault();
    const prompt = inputText.trim();
    if (!prompt || loading) return;

    const activeSessionId =
      sessionId ||
      `${userId ? `${scopePrefix}_${userId}` : "guest"}_${crypto.randomUUID()}`;
    if (!sessionId) {
      setSessionId(activeSessionId);
      localStorage.setItem(storageKey, activeSessionId);
    }

    setMessages((prev) => [...prev, { role: "user", text: prompt }]);
    setInputText("");
    setLoading(true);
    setHistoryError("");

    try {
      const res = await fetch(`${API_BASE}/api/rag/chat`, {
        method: "POST",
        headers: authHeaders,
        credentials: "include",
        body: JSON.stringify({
          sessionId: activeSessionId,
          prompt,
          ...(userId ? { userId } : {}),
          ...(userEmail ? { userEmail } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401 && token) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            text: "Your login session has expired, so this message was not saved. Please log in again to continue with your saved history.",
          },
        ]);
        return;
      }

      if (!res.ok) {
        const fallback =
          data?.answer ||
          data?.reply ||
          data?.error ||
          data?.message ||
          `HTTP ${res.status}`;
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            text: sanitizeErrorText(fallback, res.status),
            sources: data?.sources || [],
            products: data?.products || [],
          },
        ]);
        return;
      }

      const rawReply = data.answer || data.reply || "";
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: stripStars(sanitizeErrorText(rawReply)),
          sources: data.sources || [],
          products: data.products || [],
        },
      ]);

      if (token) {
        await fetchSessions().catch(() => {});
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: sanitizeErrorText(err?.message || "Network error."),
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  const showBackdrop =
    (isCompact && sidebar && navDrawerOpen) || (token && isMobile && historyDrawerOpen);

  return (
    <div
      style={{
        display: "flex",
        height: "100dvh",
        width: "100%",
        maxWidth: "100%",
        overflow: "hidden",
        background: "#000000",
        color: "#f5f5f5",
        position: "relative",
        boxSizing: "border-box",
      }}
    >
      {showBackdrop && (
        <div
          onClick={() => {
            setNavDrawerOpen(false);
            setHistoryDrawerOpen(false);
          }}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.65)",
            zIndex: 35,
          }}
        />
      )}

      {/* 1. Optional Main Navigation Sidebar (left side) */}
      {sidebar ? (
        <div
          style={{
            width: "clamp(210px, 18vw, 260px)",
            flex: "0 0 clamp(210px, 18vw, 260px)",
            minWidth: 0,
            height: "100dvh",
            overflowY: "auto",
            background: "#050505",
            borderRight: "1px solid #1f1f23",
            zIndex: 40,
            boxSizing: "border-box",
            ...(isCompact
              ? {
                  position: "fixed",
                  top: 0,
                  left: 0,
                  width: "min(260px, 85vw)",
                  transform: navDrawerOpen
                    ? "translateX(0)"
                    : "translateX(-100%)",
                  transition: "transform 0.2s ease",
                }
              : { position: "relative" }),
          }}
        >
          <div style={{ width: "100%", minWidth: 0 }}>
            {typeof sidebar === "function"
              ? sidebar({ close: () => setNavDrawerOpen(false), isCompact })
              : sidebar}
          </div>
        </div>
      ) : null}

      {/* 2. Saved Chat History Sidebar (shown on authenticated user & admin login) */}
      {token && (
        <aside
          style={{
            width: "clamp(220px, 22vw, 300px)",
            flex: "0 0 clamp(220px, 22vw, 300px)",
            minWidth: 0,
            height: "100dvh",
            borderRight: "1px solid #222222",
            background: "#09090b",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            padding: "16px",
            boxSizing: "border-box",
            zIndex: 40,
            ...(isMobile
              ? {
                  position: "fixed",
                  top: 0,
                  left: 0,
                  width: "min(300px, 86vw)",
                  transform: historyDrawerOpen
                    ? "translateX(0)"
                    : "translateX(-100%)",
                  transition: "transform 0.2s ease",
                }
              : { position: "relative" }),
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "8px",
              marginBottom: "12px",
              flexShrink: 0,
            }}
          >
            <h2
              style={{
                fontSize: "12px",
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: "#a1a1aa",
                margin: 0,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                minWidth: 0,
              }}
            >
              Saved History ({sessions.length})
            </h2>
            <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
              <button
                type="button"
                onClick={startNewChat}
                style={{
                  padding: "5px 10px",
                  borderRadius: "6px",
                  background: "#ffffff",
                  color: "#000000",
                  border: "none",
                  fontWeight: 700,
                  fontSize: "11px",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                + New Chat
              </button>
              {isMobile && (
                <button
                  type="button"
                  onClick={() => setHistoryDrawerOpen(false)}
                  aria-label="Close history"
                  style={{
                    padding: "5px 8px",
                    borderRadius: "6px",
                    background: "#18181b",
                    color: "#f4f4f5",
                    border: "1px solid #27272a",
                    fontSize: "11px",
                    cursor: "pointer",
                  }}
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
            }}
          >
            {loadingHistory && (
              <p style={{ fontSize: "12px", color: "#71717a", margin: 0 }}>
                Loading sessions...
              </p>
            )}
            {!loadingHistory && sessions.length === 0 && (
              <p style={{ fontSize: "12px", color: "#71717a", margin: 0 }}>
                No conversations yet.
              </p>
            )}

            {sessions.map((s) => {
              const active = s._id === sessionId;
              return (
                <button
                  key={s._id}
                  type="button"
                  onClick={() => loadThread(s._id)}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: "10px 12px",
                    borderRadius: "6px",
                    border: "1px solid #27272a",
                    background: active ? "#ffffff" : "#111111",
                    color: active ? "#000000" : "#e4e4e7",
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                  title={s.title || s._id}
                >
                  <div
                    style={{
                      fontSize: "13px",
                      fontWeight: 600,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {s.title || "Untitled Chat"}
                  </div>
                  <div
                    style={{
                      fontSize: "11px",
                      marginTop: "4px",
                      color: active ? "#3f3f46" : "#71717a",
                    }}
                  >
                    {s.messageCount != null ? `${s.messageCount} msgs · ` : ""}
                    {s.updatedAt
                      ? new Date(s.updatedAt).toLocaleDateString()
                      : ""}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {/* 3. Main Thread + Composer */}
      <section
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          height: "100dvh",
          overflow: "hidden",
          background: "#000000",
        }}
      >
        <header
          style={{
            flexShrink: 0,
            padding: "18px clamp(16px, 3vw, 28px) 14px",
            borderBottom: "1px solid #27272a",
            background: "#000000",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: "11px",
                letterSpacing: "0.16em",
                textTransform: "uppercase",
                color: "#a1a1aa",
                marginBottom: "4px",
              }}
            >
              {isAdmin ? "NOVACHIC ADMIN AI" : "NOVACHIC ASSISTANT"}
            </div>
            <h1
              style={{
                fontSize: "clamp(20px, 2.2vw, 28px)",
                fontWeight: 700,
                margin: 0,
                lineHeight: 1.2,
              }}
            >
              AI Chatbot &amp; Saved History
            </h1>
          </div>

          <div
            style={{
              display: "flex",
              gap: "8px",
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <span style={{ fontSize: "12px", color: "#71717a" }}>
              {token
                ? "Saved to your account"
                : "Guest mode (history not persisted)"}
            </span>
            {(!token || isMobile) && (
              <button
                type="button"
                onClick={startNewChat}
                style={{
                  padding: "7px 11px",
                  borderRadius: "6px",
                  background: "#ffffff",
                  color: "#000000",
                  border: "none",
                  fontWeight: 700,
                  fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                New Chat
              </button>
            )}
            {isCompact && sidebar && (
              <button
                type="button"
                onClick={() => setNavDrawerOpen(true)}
                style={{
                  padding: "7px 11px",
                  borderRadius: "6px",
                  background: "#18181b",
                  color: "#f4f4f5",
                  border: "1px solid #27272a",
                  fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                Menu
              </button>
            )}
            {token && isMobile && (
              <button
                type="button"
                onClick={() => setHistoryDrawerOpen(true)}
                style={{
                  padding: "7px 11px",
                  borderRadius: "6px",
                  background: "#18181b",
                  color: "#f4f4f5",
                  border: "1px solid #27272a",
                  fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                History ({sessions.length})
              </button>
            )}
          </div>
        </header>

        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            overflowX: "hidden",
            padding: "20px clamp(16px, 3vw, 28px)",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          {historyError && (
            <div style={{ color: "#f87171", fontSize: "13px" }}>
              {historyError}
            </div>
          )}

          {messages.length === 0 && !loadingHistory && !historyError && (
            <div
              style={{
                maxWidth: "min(720px, 88%)",
                alignSelf: "flex-start",
                background: "#111111",
                color: "#f4f4f5",
                border: "1px solid #27272a",
                borderRadius: "10px",
                padding: "12px 16px",
                fontSize: "13px",
                lineHeight: 1.55,
              }}
            >
              Hello! Welcome to NovaChic. How can I assist you with our catalog
              today?
            </div>
          )}

          {messages.map((m, i) => {
            const isUser = m.role === "user";
            return (
              <div
                key={i}
                style={{
                  maxWidth: "min(720px, 88%)",
                  alignSelf: isUser ? "flex-end" : "flex-start",
                  background: isUser ? "#ffffff" : "#111111",
                  color: isUser ? "#000000" : "#f4f4f5",
                  border: isUser ? "none" : "1px solid #27272a",
                  borderRadius: "10px",
                  padding: "12px 16px",
                  fontSize: "13px",
                  lineHeight: 1.55,
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                  wordBreak: "break-word",
                }}
              >
                <div>{isUser ? m.text : stripStars(m.text)}</div>

                {m.products?.length > 0 && (
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "8px",
                      marginTop: "10px",
                    }}
                  >
                    {m.products.map((p, idx) => (
                      <button
                        key={p._id || `${p.name}-${idx}`}
                        type="button"
                        onClick={() =>
                          navigate(
                            p.actionUrl ||
                              (isAdmin && p._id
                                ? `/admin/inventory?productId=${p._id}`
                                : p._id
                                  ? `/product/${p._id}`
                                  : "/shop")
                          )
                        }
                        style={{
                          padding: "6px 12px",
                          fontSize: "12px",
                          borderRadius: "6px",
                          border: "1px solid #52525b",
                          backgroundColor: "#09090b",
                          color: "#ffffff",
                          cursor: "pointer",
                        }}
                      >
                        {isAdmin
                          ? `View in Inventory: ${stripStars(p.name)}`
                          : `View: ${stripStars(p.name)}`}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {loading && (
            <p style={{ fontSize: "12px", color: "#a1a1aa", margin: 0 }}>
              Thinking...
            </p>
          )}
          <div ref={messagesEndRef} />
        </div>

        <form
          onSubmit={handleSend}
          style={{
            flexShrink: 0,
            borderTop: "1px solid #222222",
            background: "#09090b",
            padding: "14px clamp(16px, 3vw, 28px)",
          }}
        >
          <div
            style={{
              display: "flex",
              gap: "10px",
              maxWidth: "900px",
              width: "100%",
              minWidth: 0,
            }}
          >
            <input
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Continue this conversation..."
              disabled={loading}
              style={{
                flex: 1,
                minWidth: 0,
                padding: "12px 14px",
                borderRadius: "8px",
                border: "1px solid #3f3f46",
                background: "#111111",
                color: "#ffffff",
                fontSize: "13px",
                outline: "none",
              }}
            />
            <button
              type="submit"
              disabled={loading || !inputText.trim()}
              style={{
                padding: "12px 20px",
                borderRadius: "8px",
                border: "none",
                background: "#ffffff",
                color: "#000000",
                fontWeight: 700,
                fontSize: "13px",
                cursor:
                  loading || !inputText.trim() ? "not-allowed" : "pointer",
                opacity: loading || !inputText.trim() ? 0.6 : 1,
                flexShrink: 0,
              }}
            >
              {loading ? "Thinking..." : "Send"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}