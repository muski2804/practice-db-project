import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import Sidebar from '../components/Sidebar';

function cleanRolePrefix(text = '', role = '') {
  const raw = String(text || '').trim();
  if (role === 'user') return raw.replace(/^user\s*:\s*/i, '');
  if (role === 'assistant') return raw.replace(/^assistant\s*:\s*/i, '');
  return raw;
}

function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
}

function getSessionKey(userId) {
  if (userId) return `user:${userId}`;
  try {
    const existing = localStorage.getItem('novachic_chat_session');
    if (existing) return existing;
    const created = `guest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem('novachic_chat_session', created);
    return created;
  } catch {
    return 'guest';
  }
}

function hasStoredAuth() {
  try {
    if (
      localStorage.getItem('token') ||
      localStorage.getItem('authToken') ||
      localStorage.getItem('accessToken')
    ) {
      return true;
    }
    const parsed = getStoredUser();
    return Boolean(
      parsed?.token || parsed?.accessToken || parsed?._id || parsed?.id
    );
  } catch {
    return false;
  }
}

export default function Assistant() {
  const currentUser = getStoredUser();
  const userId = currentUser?._id || currentUser?.id || null;
  const isAdmin =
    String(currentUser?.role || '').toLowerCase() === 'admin' ||
    Boolean(currentUser?.isAdmin || currentUser?.is_admin);

  const [sessionId, setSessionId] = useState(() => getSessionKey(userId));
  const [sessions, setSessions] = useState([]);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [authExpired, setAuthExpired] = useState(false);
  const [error, setError] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 900 : false
  );

  const bottomRef = useRef(null);

  useEffect(() => {
    const onResize = () => setIsNarrow(window.innerWidth <= 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const sessionsEndpoint = isAdmin ? '/rag/sessions' : '/rag/my-sessions';
  const sessionMessagesEndpoint = (id) =>
    isAdmin
      ? `/rag/sessions/${encodeURIComponent(id)}`
      : `/rag/my-sessions/${encodeURIComponent(id)}`;

  async function fetchSessionsList() {
    if (!hasStoredAuth()) {
      setSessions([]);
      return [];
    }
    try {
      const res = await api.get(sessionsEndpoint);
      const list = Array.isArray(res.data?.sessions) ? res.data.sessions : [];
      setSessions(list);
      setAuthExpired(false);
      return list;
    } catch (err) {
      if (err.response?.status === 401) {
        setSessions([]);
        setAuthExpired(true);
        setError('Session expired (JWT expired). Please log out and log in again.');
      }
      return [];
    }
  }

  async function loadSessionsAndMessages(activeSessionId) {
    setLoadingHistory(true);
    setError('');
    try {
      const sessionList = await fetchSessionsList();

      if (hasStoredAuth() && activeSessionId) {
        try {
          const msgsRes = await api.get(sessionMessagesEndpoint(activeSessionId));
          const rawMsgs = Array.isArray(msgsRes.data?.messages)
            ? msgsRes.data.messages
            : [];
          setMessages(
            rawMsgs.map((m, idx) => ({
              id: m._id || `${idx}`,
              role: m.role === 'assistant' ? 'assistant' : 'user',
              content: cleanRolePrefix(m.content, m.role),
              products: Array.isArray(m.products) ? m.products : [],
            }))
          );
          setAuthExpired(false);
        } catch (msgErr) {
          if (msgErr.response?.status === 404) {
            setMessages([]);
          } else if (msgErr.response?.status === 401) {
            setAuthExpired(true);
            setError('Session expired (JWT expired). Please log out and log in again.');
          } else if (sessionList.length === 0) {
            setMessages([]);
          }
        }
      } else {
        setMessages([]);
      }
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    loadSessionsAndMessages(sessionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, isAdmin]);

  function handleNewChat() {
    const freshId = userId
      ? `user:${userId}_${Date.now()}`
      : `guest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      localStorage.setItem('novachic_chat_session', freshId);
    } catch {
      // ignore storage errors
    }
    setSessionId(freshId);
    setMessages([]);
    setError('');
  }

  async function handleSend(e) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;

    const tempUserMsg = {
      id: `tmp_u_${Date.now()}`,
      role: 'user',
      content: trimmed,
      products: [],
    };

    setMessages((prev) => [...prev, tempUserMsg]);
    setInput('');
    setSending(true);
    setError('');

    try {
      const res = await api.post('/rag/chat', {
        sessionId,
        prompt: trimmed,
        userPrompt: trimmed,
      });

      const replyText = cleanRolePrefix(
        res.data?.answer || res.data?.reply || 'No response received.',
        'assistant'
      );
      const products = Array.isArray(res.data?.products)
        ? res.data.products
        : [];

      setMessages((prev) => [
        ...prev,
        {
          id: `tmp_a_${Date.now()}`,
          role: 'assistant',
          content: replyText,
          products,
        },
      ]);

      await fetchSessionsList();
    } catch (err) {
      const status = err.response?.status;
      const msg =
        status === 401
          ? 'Session expired (JWT expired). Please log out and log in again.'
          : err.response?.data?.message ||
            err.response?.data?.error ||
            'Failed to get a response from NovaChic AI.';
      setError(msg);
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      style={{
        display: 'flex',
        height: '100dvh',
        width: '100%',
        background: '#000000',
        color: '#ffffff',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {!isNarrow && (
        <div style={{ width: 'clamp(210px, 18vw, 260px)', flexShrink: 0 }}>
          <Sidebar docked />
        </div>
      )}

      {isNarrow && mobileNavOpen && (
        <>
          <div
            onClick={() => setMobileNavOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0, 0, 0, 0.65)',
              zIndex: 900,
            }}
          />
          <Sidebar mobileOpen onClose={() => setMobileNavOpen(false)} />
        </>
      )}

      {/* Saved Chat History Column */}
      <aside
        style={{
          width: '260px',
          flexShrink: 0,
          borderRight: '1px solid #27272a',
          background: '#050505',
          padding: '20px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          overflowY: 'auto',
        }}
      >
        <button
          type="button"
          onClick={handleNewChat}
          style={{
            width: '100%',
            padding: '10px 14px',
            borderRadius: '8px',
            border: '1px solid #ffffff',
            background: '#ffffff',
            color: '#000000',
            fontWeight: 700,
            fontSize: '13px',
            cursor: 'pointer',
          }}
        >
          + New Chat
        </button>

        <div
          style={{
            fontSize: '11px',
            letterSpacing: '1.5px',
            color: '#a1a1aa',
            fontWeight: 700,
            marginTop: '4px',
          }}
        >
          SAVED HISTORY ({sessions.length})
        </div>

        {sessions.length === 0 && !loadingHistory && (
          <div style={{ color: '#71717a', fontSize: '13px' }}>
            {authExpired ? 'Log in again to view saved chats.' : 'No saved chats yet.'}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {sessions.map((s) => {
            const id = s.sessionId || s._id;
            const active = id === sessionId;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSessionId(id)}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: active ? '1px solid #ffffff' : '1px solid #27272a',
                  background: active ? '#18181b' : '#09090b',
                  color: '#e4e4e7',
                  fontSize: '13px',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {s.title || s.lastPrompt || id}
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main ChatGPT-Style Thread */}
      <main
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
        }}
      >
        <header
          style={{
            padding: '18px 28px',
            borderBottom: '1px solid #27272a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {isNarrow && (
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid #27272a',
                  background: '#111111',
                  color: '#ffffff',
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                Menu
              </button>
            )}
            <div>
              <div
                style={{
                  fontSize: '11px',
                  letterSpacing: '2px',
                  color: '#a1a1aa',
                  fontWeight: 700,
                }}
              >
                NOVACHIC ASSISTANT
              </div>
              <h1 style={{ margin: '4px 0 0', fontSize: '24px', fontWeight: 700 }}>
                AI Chatbot &amp; Saved History
              </h1>
            </div>
          </div>
          <span style={{ fontSize: '12px', color: '#71717a' }}>
            Saved to your account
          </span>
        </header>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '24px 28px',
            display: 'flex',
            flexDirection: 'column',
            gap: '18px',
          }}
        >
          {loadingHistory && (
            <div style={{ color: '#a1a1aa', fontSize: '14px' }}>
              Loading conversation...
            </div>
          )}

          {!loadingHistory && messages.length === 0 && !error && (
            <div style={{ color: '#a1a1aa', fontSize: '14px' }}>
              Start a conversation with NovaChic AI—ask about products, check
              your orders, or place an order.
            </div>
          )}

          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                style={{
                  display: 'flex',
                  justifyContent: isUser ? 'flex-end' : 'flex-start',
                  width: '100%',
                }}
              >
                <div
                  style={{
                    maxWidth: 'min(720px, 82%)',
                    padding: isUser ? '12px 16px' : '4px 0',
                    borderRadius: isUser ? '14px' : '0',
                    background: isUser ? '#18181b' : 'transparent',
                    border: isUser ? '1px solid #3f3f46' : 'none',
                    color: isUser ? '#ffffff' : '#e4e4e7',
                    lineHeight: 1.6,
                    fontSize: '15px',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  <div
                    style={{
                      fontSize: '11px',
                      letterSpacing: '0.06em',
                      color: '#a1a1aa',
                      marginBottom: '4px',
                      fontWeight: 700,
                    }}
                  >
                    {isUser ? 'You' : 'NovaChic AI'}
                  </div>

                  <div>{msg.content}</div>

                  {!isUser && msg.products?.length > 0 && (
                    <div
                      style={{
                        marginTop: '10px',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '8px',
                      }}
                    >
                      {msg.products.map((p) => (
                        <Link
                          key={p._id || p.name}
                          to={p.actionUrl || '/shop'}
                          style={{
                            fontSize: '12px',
                            padding: '5px 10px',
                            borderRadius: '6px',
                            border: '1px solid #3f3f46',
                            background: '#09090b',
                            color: '#ffffff',
                            textDecoration: 'none',
                          }}
                        >
                          {p.name}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {sending && (
            <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
              <div
                style={{
                  maxWidth: 'min(720px, 82%)',
                  padding: '4px 0',
                  color: '#a1a1aa',
                  fontSize: '14px',
                }}
              >
                <div
                  style={{
                    fontSize: '11px',
                    letterSpacing: '0.06em',
                    color: '#a1a1aa',
                    marginBottom: '4px',
                    fontWeight: 700,
                  }}
                >
                  NovaChic AI
                </div>
                Thinking...
              </div>
            </div>
          )}

          {error && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                flexWrap: 'wrap',
                color: '#f87171',
                fontSize: '13px',
              }}
            >
              <span>{error}</span>
              {authExpired && (
                <Link
                  to="/login"
                  style={{
                    padding: '5px 10px',
                    borderRadius: '6px',
                    border: '1px solid #f87171',
                    color: '#ffffff',
                    textDecoration: 'none',
                    fontSize: '12px',
                  }}
                >
                  Log in again
                </Link>
              )}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={handleSend}
          style={{
            padding: '14px 28px 22px',
            borderTop: '1px solid #27272a',
            display: 'flex',
            gap: '10px',
            background: '#000000',
          }}
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask anything..."
            disabled={sending}
            style={{
              flex: 1,
              padding: '12px 16px',
              borderRadius: '10px',
              border: '1px solid #3f3f46',
              background: '#09090b',
              color: '#ffffff',
              fontSize: '14px',
              outline: 'none',
            }}
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            style={{
              padding: '0 22px',
              borderRadius: '10px',
              border: '1px solid #ffffff',
              background: '#ffffff',
              color: '#000000',
              fontWeight: 700,
              fontSize: '14px',
              cursor: sending || !input.trim() ? 'not-allowed' : 'pointer',
              opacity: sending || !input.trim() ? 0.6 : 1,
            }}
          >
            Send
          </button>
        </form>
      </main>
    </div>
  );
}