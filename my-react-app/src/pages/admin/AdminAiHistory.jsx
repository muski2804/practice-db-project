import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api/axios";
import Sidebar from "../../components/Sidebar";

function stripStars(text = "") {
  return String(text || "")
    .replace(/\n*\s*Sources?:\s*[\s\S]*$/i, "")
    .replace(/\s*\[Source\s+\d+\]/gi, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([\s\S]*?)\*\*/g, "$1")
    .replace(/(^|[\s(])\*+([^*]+?)\*+(?=[\s).,!?:;]|$)/g, "$1$2")
    .replace(/^\s*\*+\s*/gm, "")
    .replace(/\s*\*+\s*$/gm, "")
    .replace(/\*+/g, "")
    .trim();
}

function extractInventoryLinksFromMessage(message) {
  const fromProducts = Array.isArray(message?.products)
    ? message.products
        .map((p, idx) => {
          const id = p?._id ? String(p._id) : "";
          const to =
            p?.actionUrl ||
            (id
              ? `/admin/inventory?productId=${encodeURIComponent(id)}&view=details`
              : "/admin/inventory");
          return {
            key: id || `${p?.name || "prod"}-${idx}`,
            label: `View in Inventory: ${stripStars(p?.name || "Product")}`,
            to,
          };
        })
        .filter((item) => Boolean(item.to))
    : [];

  if (fromProducts.length > 0) return fromProducts;

  const content = String(message?.content || "");
  const matches = [...content.matchAll(/(\/admin\/inventory\?[^\s)]+)/gi)];
  return matches.map((m, idx) => ({
    key: `url-${idx}-${m[1]}`,
    label: "Open Product in Inventory",
    to: m[1],
  }));
}

export default function AdminAiHistory() {
  const sessionsUrl = "/rag/sessions";
  const sessionPrefix = "admin";

  const [sessions, setSessions] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth : 1440
  );

  const messagesEndRef = useRef(null);
  const selectedIdRef = useRef(null);
  const draftIdsRef = useRef(new Set());
  const skipNextLoadRef = useRef(false);

  selectedIdRef.current = selectedId;

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const isCompact = viewportWidth <= 960;
  const isMobile = viewportWidth <= 780;

  const sessionMessagesUrl = useCallback(
    (id) => `/rag/sessions/${encodeURIComponent(id)}`,
    []
  );

  const refreshSessions = useCallback(
    async (selectFirstIfEmpty = false) => {
      try {
        const res = await api.get(sessionsUrl);
        const list = Array.isArray(res.data?.sessions) ? res.data.sessions : [];

        for (const s of list) {
          draftIdsRef.current.delete(s._id);
        }

        setSessions((prev) => {
          const drafts = prev.filter(
            (s) =>
              draftIdsRef.current.has(s._id) && !list.some((r) => r._id === s._id)
          );
          return [...drafts, ...list];
        });

        if (selectFirstIfEmpty && list.length > 0 && !selectedIdRef.current) {
          setSelectedId(list[0]._id);
        }
        return list;
      } catch (err) {
        setError(
          err.response?.data?.error ||
            err.response?.data?.message ||
            "Could not load saved chat history."
        );
        return [];
      }
    },
    [sessionsUrl]
  );

  useEffect(() => {
    setSelectedId(null);
    setMessages([]);
    setLoadingSessions(true);
    refreshSessions(true).finally(() => setLoadingSessions(false));
  }, [refreshSessions]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    if (skipNextLoadRef.current) {
      skipNextLoadRef.current = false;
      return;
    }
    if (draftIdsRef.current.has(selectedId)) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    setLoadingMessages(true);
    setError("");

    api
      .get(sessionMessagesUrl(selectedId))
      .then((res) => {
        if (!cancelled) {
          setMessages(
            Array.isArray(res.data?.messages) ? res.data.messages : []
          );
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err.response?.data?.error ||
              err.response?.data?.message ||
              "Could not load messages for this chat."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, sessionMessagesUrl]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  function handleNewChat() {
    const id = `${sessionPrefix}_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 7)}`;
    draftIdsRef.current.add(id);
    skipNextLoadRef.current = true;
    setSessions((prev) => [
      {
        _id: id,
        title: "New Chat",
        messageCount: 0,
        lastMessageAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    setSelectedId(id);
    setMessages([]);
    setPrompt("");
    setError("");
    setHistoryDrawerOpen(false);
  }

  async function handleSend(e) {
    e.preventDefault();
    const text = prompt.trim();
    if (!text || sending) return;

    const activeId =
      selectedIdRef.current ||
      `${sessionPrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (!selectedIdRef.current) {
      draftIdsRef.current.add(activeId);
      skipNextLoadRef.current = true;
      setSelectedId(activeId);
    }

    setMessages((prev) => [
      ...prev,
      { _id: `tmp_u_${Date.now()}`, role: "user", content: text },
    ]);
    setPrompt("");
    setSending(true);
    setError("");

    try {
      const res = await api.post("/rag/chat", {
        sessionId: activeId,
        prompt: text,
      });
      const reply = stripStars(
        res.data?.answer || res.data?.reply || "No response received."
      );
      const products = Array.isArray(res.data?.products)
        ? res.data.products
        : [];
      const blocked = Boolean(res.data?.blocked);

      setMessages((prev) => [
        ...prev,
        {
          _id: `tmp_a_${Date.now()}`,
          role: "assistant",
          content: reply,
          products,
          blocked,
        },
      ]);

      await refreshSessions(false);
    } catch (err) {
      setError(
        err.response?.data?.error ||
          err.response?.data?.message ||
          "Failed to send message."
      );
    } finally {
      setSending(false);
    }
  }

  const showBackdrop =
    (isCompact && navDrawerOpen) || (isMobile && historyDrawerOpen);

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
        fontFamily: "sans-serif",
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

      {/* 1. Admin Sidebar */}
      <div
        style={{
          width: "clamp(220px, 19vw, 260px)",
          flex: "0 0 clamp(220px, 19vw, 260px)",
          minWidth: 0,
          height: "100dvh",
          overflowY: "auto",
          background: "#09090b",
          zIndex: 40,
          boxSizing: "border-box",
          ...(isCompact
            ? {
                position: "fixed",
                top: 0,
                left: 0,
                width: "min(260px, 85vw)",
                transform: navDrawerOpen ? "translateX(0)" : "translateX(-100%)",
                transition: "transform 0.2s ease",
              }
            : { position: "relative" }),
        }}
      >
        <div style={{ width: "100%", minWidth: 0 }}>
          <Sidebar
            docked={true}
            mobileOpen={navDrawerOpen}
            onClose={isCompact ? () => setNavDrawerOpen(false) : null}
          />
        </div>
      </div>

      {/* 2. AI Chat History Sessions Column */}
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
              onClick={handleNewChat}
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
          {loadingSessions && (
            <p style={{ fontSize: "12px", color: "#71717a", margin: 0 }}>
              Loading sessions...
            </p>
          )}
          {!loadingSessions && sessions.length === 0 && (
            <p style={{ fontSize: "12px", color: "#71717a", margin: 0 }}>
              No conversations yet.
            </p>
          )}

          {sessions.map((s) => {
            const active = selectedId === s._id;
            return (
              <button
                key={s._id}
                type="button"
                onClick={() => {
                  setSelectedId(s._id);
                  setHistoryDrawerOpen(false);
                }}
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
                  {stripStars(s.title) || "Untitled Chat"}
                </div>
                <div
                  style={{
                    fontSize: "11px",
                    marginTop: "4px",
                    color: active ? "#3f3f46" : "#71717a",
                  }}
                >
                  {s.messageCount ?? 0} msgs ·{" "}
                  {s.lastMessageAt
                    ? new Date(s.lastMessageAt).toLocaleDateString()
                    : ""}
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* 3. Pinned Header + Scrollable Conversation Thread + Composer */}
      <section
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          height: "100dvh",
          minWidth: 0,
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
              NOVACHIC ADMIN AI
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
            {isMobile && (
              <button
                type="button"
                onClick={handleNewChat}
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
                + New Chat
              </button>
            )}
            {isCompact && (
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
            {isMobile && (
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
          {loadingMessages && (
            <p style={{ fontSize: "13px", color: "#a1a1aa", margin: 0 }}>
              Loading messages...
            </p>
          )}
          {!loadingMessages &&
            messages.map((m, idx) => {
              const isUser = m.role === "user";
              const inventoryLinks = !isUser
                ? extractInventoryLinksFromMessage(m)
                : [];

              return (
                <div
                  key={m._id || idx}
                  style={{
                    maxWidth: "min(720px, 88%)",
                    alignSelf: isUser ? "flex-end" : "flex-start",
                    background: isUser ? "#ffffff" : "#111111",
                    color: isUser ? "#000000" : "#f4f4f5",
                    border: isUser
                      ? "none"
                      : m.blocked
                        ? "1px solid #7f1d1d"
                        : "1px solid #27272a",
                    borderRadius: "10px",
                    padding: "12px 16px",
                    fontSize: "13px",
                    lineHeight: 1.55,
                    whiteSpace: "pre-wrap",
                    overflowWrap: "anywhere",
                    wordBreak: "break-word",
                  }}
                >
                  {m.blocked && (
                    <div
                      style={{
                        fontSize: "10px",
                        fontWeight: 700,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        color: "#fca5a5",
                        marginBottom: "6px",
                      }}
                    >
                      Admin Restriction
                    </div>
                  )}
                  <div>{isUser ? m.content : stripStars(m.content)}</div>

                  {inventoryLinks.length > 0 && (
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "8px",
                        marginTop: "10px",
                      }}
                    >
                      {inventoryLinks.map((link) => (
                        <Link
                          key={link.key}
                          to={link.to}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            padding: "6px 10px",
                            borderRadius: "6px",
                            background: "#ffffff",
                            color: "#000000",
                            fontSize: "12px",
                            fontWeight: 700,
                            textDecoration: "none",
                          }}
                        >
                          {link.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          {sending && (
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
            position: "relative",
            zIndex: 20,
          }}
        >
          {error && (
            <div
              style={{
                fontSize: "12px",
                color: "#f87171",
                marginBottom: "8px",
              }}
            >
              {error}
            </div>
          )}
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
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Continue this conversation..."
              disabled={sending}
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
              disabled={sending || !prompt.trim()}
              style={{
                padding: "12px 20px",
                borderRadius: "8px",
                border: "none",
                background: "#ffffff",
                color: "#000000",
                fontWeight: 700,
                fontSize: "13px",
                cursor:
                  sending || !prompt.trim() ? "not-allowed" : "pointer",
                opacity: sending || !prompt.trim() ? 0.6 : 1,
                flexShrink: 0,
              }}
            >
              {sending ? "Sending..." : "Send"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}