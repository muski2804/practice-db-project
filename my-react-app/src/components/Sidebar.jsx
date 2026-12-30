import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { BACKEND_URL } from "../config.js";

const COMPLAINTS_API = `${BACKEND_URL}/api/complaints`;

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('user') || '{}') || {};
  } catch {
    return {};
  }
}

export default function Sidebar({
  docked = false,
  mobileOpen = false,
  onClose = null,
}) {
  const location = useLocation();
  const navigate = useNavigate();

  const storedUser = readStoredUser();
  const role =
    localStorage.getItem('role') ||
    storedUser?.role ||
    (storedUser?.isAdmin ? 'admin' : 'user');
  const isAdmin = String(role || '').toLowerCase() === 'admin';

  const [unreadComplaints, setUnreadComplaints] = useState(0);
  const lastSeenIdRef = useRef(null);

  useEffect(() => {
    if (!isAdmin) return;

    let cancelled = false;
    const token =
      localStorage.getItem('token') ||
      localStorage.getItem('adminToken') ||
      '';
    const headers = {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    };

    const checkComplaints = async () => {
      try {
        const res = await fetch(COMPLAINTS_API, { headers });
        if (!res.ok || cancelled) return;

        const data = await res.json();
        const list = Array.isArray(data.complaints)
          ? data.complaints
          : Array.isArray(data)
            ? data
            : [];

        const unread =
          typeof data.unreadCount === 'number'
            ? data.unreadCount
            : list.filter((c) => !c.isReadByAdmin).length;

        if (!cancelled) {
          setUnreadComplaints(unread);
        }

        if (list.length > 0) {
          const newest = list[0];
          const isNewAfterLoad =
            lastSeenIdRef.current && lastSeenIdRef.current !== newest._id;
          const onComplaintsPage = location.pathname === '/admin/complaints';

          if (
            !cancelled &&
            isNewAfterLoad &&
            !newest.isReadByAdmin &&
            !onComplaintsPage
          ) {
            toast.info(
              `New complaint from ${newest.name}: "${newest.subject || 'Support ticket'}"`
            );
          }
          lastSeenIdRef.current = newest._id;
        }
      } catch {
        // Silent fail so navigation never breaks if backend is offline
      }
    };

    const handleComplaintsUpdated = (e) => {
      if (cancelled) return;
      if (typeof e.detail?.unreadCount === 'number') {
        setUnreadComplaints(e.detail.unreadCount);
      } else {
        checkComplaints();
      }
    };

    checkComplaints();
    const interval = setInterval(checkComplaints, 10000);
    window.addEventListener('complaints:updated', handleComplaintsUpdated);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener('complaints:updated', handleComplaintsUpdated);
    };
  }, [isAdmin, location.pathname]);

  const adminLinks = [
    { name: 'Dashboard', path: '/admin/dashboard' },
    { name: 'Orders Management', path: '/admin/orders' },
    { name: 'Orders Packed Status', path: '/admin/packed-orders' },
    { name: 'Products Inventory', path: '/admin/inventory' },
    { name: 'Add / Delete Product', path: '/admin/manage-products' },
    { name: 'Customer Complaints', path: '/admin/complaints' },
    { name: 'AI Chat History', path: '/admin/ai-history' },
  ];

  const customerLinks = [
    { name: 'Shop Catalog', path: '/shop' },
    { name: 'Shopping Cart', path: '/cart' },
    { name: 'Checkout', path: '/checkout' },
    { name: 'My Orders', path: '/orders' },
    { name: 'Customer Support / Complaints', path: '/contact' },
    { name: 'My Profile', path: '/profile' },
    { name: 'AI Chatbot', path: '/ai-chatbot' },
    { name: 'Settings', path: '/settings' },
  ];

  const links = isAdmin ? adminLinks : customerLinks;

  const handleLogout = () => {
    localStorage.clear();
    if (onClose) onClose();
    navigate('/login');
  };

  return (
    <aside
      style={{
        width: docked ? '100%' : 'min(260px, 85vw)',
        minWidth: 0,
        backgroundColor: '#09090b',
        borderRight: '1px solid #27272a',
        height: '100dvh',
        minHeight: 0,
        position: docked ? 'relative' : 'fixed',
        top: docked ? undefined : 0,
        left: docked ? undefined : 0,
        padding: '20px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        color: '#ffffff',
        zIndex: docked ? 1 : 1000,
        boxSizing: 'border-box',
        overflowY: 'auto',
        transform: !docked && mobileOpen ? 'translateX(0)' : undefined,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginBottom: '8px',
          }}
        >
          <h2
            style={{
              fontSize: 'clamp(15px, 1.25vw, 18px)',
              fontWeight: 'bold',
              letterSpacing: '0.15em',
              margin: 0,
              whiteSpace: 'nowrap',
            }}
          >
            ✦ NOVACHIC
          </h2>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation"
              style={{
                backgroundColor: '#18181b',
                color: '#f4f4f5',
                border: '1px solid #27272a',
                borderRadius: '6px',
                padding: '4px 8px',
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          )}
        </div>

        <div
          style={{
            display: 'inline-block',
            fontSize: '10px',
            fontWeight: 'bold',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            backgroundColor: isAdmin
              ? 'rgba(234, 179, 8, 0.2)'
              : 'rgba(59, 130, 246, 0.2)',
            color: isAdmin ? '#facc15' : '#60a5fa',
            padding: '4px 8px',
            borderRadius: '4px',
            marginBottom: '20px',
          }}
        >
          {isAdmin ? 'Administrator Account' : 'User Account'}
        </div>

        <p
          style={{
            fontSize: '10px',
            textTransform: 'uppercase',
            color: '#71717a',
            letterSpacing: '0.1em',
            marginBottom: '12px',
          }}
        >
          {isAdmin ? 'Admin Control' : 'Member Navigation'}
        </p>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {links.map((link) => {
            const active = location.pathname === link.path;
            const showBadge =
              isAdmin &&
              link.path === '/admin/complaints' &&
              unreadComplaints > 0;

            return (
              <Link
                key={link.path}
                to={link.path}
                onClick={() => {
                  if (onClose) onClose();
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  padding: '9px 12px',
                  borderRadius: '6px',
                  fontSize: 'clamp(12.5px, 1vw, 14px)',
                  fontWeight: '500',
                  textDecoration: 'none',
                  backgroundColor: active ? '#ffffff' : 'transparent',
                  color: active ? '#000000' : '#a1a1aa',
                  overflowWrap: 'anywhere',
                }}
              >
                <span>{link.name}</span>
                {showBadge && (
                  <span
                    style={{
                      minWidth: '20px',
                      height: '20px',
                      padding: '0 6px',
                      borderRadius: '999px',
                      backgroundColor: active ? '#000000' : '#ffffff',
                      color: active ? '#ffffff' : '#000000',
                      fontSize: '11px',
                      fontWeight: '700',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {unreadComplaints}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <button
        type="button"
        onClick={handleLogout}
        style={{
          width: '100%',
          textAlign: 'left',
          padding: '10px 12px',
          fontSize: '14px',
          color: '#f87171',
          backgroundColor: 'transparent',
          border: 'none',
          borderRadius: '6px',
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        Logout
      </button>
    </aside>
  );
}