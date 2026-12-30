import { useEffect, useRef, useState } from "react";
import api from "../api/axios";

function stripFormattingArtifacts(text = "") {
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

function getUserAuthInfo() {
  const token =
    localStorage.getItem("token") ||
    localStorage.getItem("userToken") ||
    localStorage.getItem("accessToken") ||
    "";

  let user = null;
  try {
    const raw =
      localStorage.getItem("user") || localStorage.getItem("userInfo") || "";
    if (raw) user = JSON.parse(raw);
  } catch {
    user = null;
  }

  const userId = String(user?._id || user?.id || "").trim();
  const email = String(user?.email || "").trim().toLowerCase();
  // Saved history needs a token: the server identifies users only from it.
  const isLoggedIn = Boolean(token);
  const isAdmin =
    String(localStorage.getItem("role") || user?.role || "").toLowerCase() === "admin";

  return { token, userId, email, isLoggedIn, isAdmin };
}

function headerButtonStyle(primary) {
  return {
    padding: "4px 10px",
    borderRadius: 6,
    border: primary ? "none" : "1px solid #3f3f46",
    background: primary ? "#ffffff" : "#18181b",
    color: primary ? "#000000" : "#f4f4f5",
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
    whiteSpace: "nowrap",
    flexShrink: 0,
  };
}

export default function CustomerChatWidget() {
  const auth = getUserAuthInfo();
  const storageKey = auth.isLoggedIn
    ? `rag_session_id_user_${auth.userId || auth.email}`
    : "rag_session_id_guest";

  const [open, setOpen] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [sessionId, setSessionId] = useState(() => {
    const saved = localStorage.getItem(storageKey);
    if (saved) return saved;
    const fresh = `${auth.isLoggedIn ? "user" : "guest"}_${
      auth.userId || "anon"
    }_${Date.now()}`;
    localStorage.setItem(storageKey, fresh);
    return fresh;
  });

  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef(null);

  const authHeaders = auth.token
    ? { Authorization: `Bearer ${auth.token}` }
    : {};

  // Admins (this widget is also on the admin dashboard) keep their chats under
  // /rag/sessions; customers under /rag/my-sessions. Guests have no saved history.
  const sessionsBase = auth.isAdmin ? "/rag/sessions" : "/rag/my-sessions";

  async function loadUserSessions() {
    if (!auth.isLoggedIn) return;
    try {
      const res = await api.get(sessionsBase, {
        headers: authHeaders,
        skipErrorToast: true,
      });
      setSessions(res.data?.sessions || []);
    } catch {
      // Ignore if unauthenticated
    }
  }

  async function loadThread(targetSessionId) {
    if (!targetSessionId || !auth.isLoggedIn) return;
    try {
      const endpoint = `${sessionsBase}/${encodeURIComponent(targetSessionId)}`;
      const res = await api.get(endpoint, { headers: authHeaders, skipErrorToast: true });
      const rows = Array.isArray(res.data?.messages) ? res.data.messages : [];
      setMessages(
        rows.map((m) => ({
          _id: m._id,
          role: m.role,
          content:
            m.role === "assistant"
              ? stripFormattingArtifacts(m.content)
              : m.content,
        }))
      );
    } catch {
      // Keep current state on transient error
    }
  }

  useEffect(() => {
    if (!open) return;
    loadUserSessions();
    loadThread(sessionId);
  }, [open, sessionId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  function startNewChat() {
    const fresh = `${auth.isLoggedIn ? "user" : "guest"}_${
      auth.userId || "anon"
    }_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    localStorage.setItem(storageKey, fresh);
    setSessionId(fresh);
    setMessages([]);
    setError("");
  }

  async function handleSend(e) {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;

    setError("");
    setSending(true);
    setInput("");
    setMessages((prev) => [
      ...prev,
      { _id: `u_${Date.now()}`, role: "user", content: text },
    ]);

    try {
      const res = await api.post(
        "/rag/chat",
        {
          sessionId,
          prompt: text,
          ...(auth.userId ? { userId: auth.userId } : {}),
          ...(auth.email ? { userEmail: auth.email } : {}),
        },
        { headers: authHeaders, skipErrorToast: true }
      );

      const reply = stripFormattingArtifacts(
        res.data?.answer || res.data?.reply || "No response received."
      );
      setMessages((prev) => [
        ...prev,
        { _id: `a_${Date.now()}`, role: "assistant", content: reply },
      ]);
      await loadUserSessions();
    } catch (err) {
      setError(
        err.response?.status === 401
          ? "Your login session has expired, so this message was not saved. Please log in again."
          : err.response?.data?.error || "Could not send message."
      );
    } finally {
      setSending(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{
          position: "fixed",
          bottom: 20,
          right: 20,
          padding: "12px 18px",
          borderRadius: 999,
          background: "#111",
          color: "#fff",
          border: "1px solid #333",
          cursor: "pointer",
          zIndex: 999,
        }}
      >
        Chat with NovaChic AI
      </button>
    );
  }

  return (
    <div
      style={{
        position: "fixed",
        bottom: 20,
        right: 20,
        width: "min(390px, calc(100vw - 40px))",
        height: "min(560px, 75vh)",
        display: "flex",
        flexDirection: "column",
        background: "#09090b",
        color: "#f4f4f5",
        border: "1px solid #27272a",
        borderRadius: 12,
        overflow: "hidden",
        zIndex: 999,
      }}
    >
      <div
        style={{
          padding: "10px 12px",
          borderBottom: "1px solid #27272a",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
        }}
      >
        <strong style={{ fontSize: 13, whiteSpace: "nowrap" }}>NovaChic AI</strong>
        <div style={{ display: "flex", gap: 6, alignItems: "center", minWidth: 0 }}>
          {auth.isLoggedIn && sessions.length > 0 && (
            <select
              value={sessionId}
              onChange={(e) => {
                const nextId = e.target.value;
                localStorage.setItem(storageKey, nextId);
                setSessionId(nextId);
              }}
              style={{
                background: "#18181b",
                color: "#fff",
                border: "1px solid #3f3f46",
                borderRadius: 6,
                fontSize: 11,
                maxWidth: 150,
                minWidth: 0,
                padding: "4px 6px",
              }}
            >
              {sessions.map((s) => (
                <option key={s._id} value={s._id}>
                  {stripFormattingArtifacts(s.title) || s._id}
                </option>
              ))}
            </select>
          )}
          <button type="button" onClick={startNewChat} style={headerButtonStyle(true)}>
            + New Chat
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close chat"
            style={headerButtonStyle(false)}
          >
            ✕
          </button>
        </div>
      </div>

      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: 12,
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        {messages.map((m, i) => (
          <div
            key={m._id || i}
            style={{
              alignSelf: m.role === "user" ? "flex-end" : "flex-start",
              background: m.role === "user" ? "#fff" : "#18181b",
              color: m.role === "user" ? "#000" : "#f4f4f5",
              padding: "8px 12px",
              borderRadius: 8,
              fontSize: 12.5,
              whiteSpace: "pre-wrap",
              maxWidth: "85%",
            }}
          >
            {m.content}
          </div>
        ))}
        {sending && (
          <div style={{ fontSize: 11, color: "#a1a1aa" }}>Thinking...</div>
        )}
        {error && (
          <div style={{ fontSize: 11, color: "#f87171" }}>{error}</div>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSend}
        style={{
          display: "flex",
          gap: 6,
          padding: 10,
          borderTop: "1px solid #27272a",
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about products, orders, or checkout..."
          style={{
            flex: 1,
            padding: "8px 10px",
            borderRadius: 6,
            border: "1px solid #3f3f46",
            background: "#111",
            color: "#fff",
            fontSize: 12.5,
          }}
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          style={{
            ...headerButtonStyle(true),
            padding: "8px 14px",
            fontSize: 12.5,
            opacity: sending || !input.trim() ? 0.6 : 1,
          }}
        >
          Send
        </button>
      </form>
    </div>
  );
}