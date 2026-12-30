import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../api/axios';
import Sidebar from '../components/Sidebar';

export default function MyOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [resendingId, setResendingId] = useState('');
  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 900 : false
  );

  useEffect(() => {
    const onResize = () => setIsNarrow(window.innerWidth <= 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadOrders() {
      try {
        const res = await api.get('/orders/my');
        const list = Array.isArray(res.data?.orders) ? res.data.orders : [];
        if (!cancelled) {
          setOrders(list);
          setError('');
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err.response?.data?.message ||
              err.response?.data?.error ||
              'Failed to load your orders.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadOrders();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleResendEmail(orderId) {
    if (!orderId || resendingId) return;
    setResendingId(orderId);
    try {
      await api.post(`/orders/${encodeURIComponent(orderId)}/resend-email`);
      toast.success('Confirmation email sent.');
    } catch (err) {
      toast.info(
        err.response?.data?.message ||
          'Confirmation email is sent automatically when an order is placed.'
      );
    } finally {
      setResendingId('');
    }
  }

  return (
    <div
      style={{
        display: 'flex',
        minHeight: '100dvh',
        width: '100%',
        background: '#000000',
        color: '#ffffff',
        boxSizing: 'border-box',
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

      <main
        style={{
          flex: 1,
          minWidth: 0,
          padding: '28px clamp(16px, 3vw, 36px)',
          boxSizing: 'border-box',
        }}
      >
        <header
          style={{
            borderBottom: '1px solid #27272a',
            paddingBottom: '16px',
            marginBottom: '24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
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
                  color: '#a1a1aa',
                  fontSize: '11px',
                  letterSpacing: '2px',
                  fontWeight: 700,
                }}
              >
                NOVACHIC ACCOUNT
              </div>
              <h1 style={{ margin: '4px 0 0', fontSize: '26px', fontWeight: 700 }}>
                My Orders
              </h1>
            </div>
          </div>

          <Link
            to="/shop"
            style={{
              padding: '10px 16px',
              borderRadius: '8px',
              background: '#ffffff',
              color: '#000000',
              textDecoration: 'none',
              fontWeight: 700,
              fontSize: '13px',
            }}
          >
            Continue Shopping
          </Link>
        </header>

        {loading && <p style={{ color: '#a1a1aa' }}>Loading your orders...</p>}
        {error && <p style={{ color: '#f87171' }}>{error}</p>}

        {!loading && !error && orders.length === 0 && (
          <div
            style={{
              border: '1px solid #27272a',
              borderRadius: '10px',
              padding: '28px',
              background: '#09090b',
              color: '#a1a1aa',
            }}
          >
            You have not placed any orders yet.
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {orders.map((order) => {
            const recipientEmail = order?.user?.email || '';
            return (
              <div
                key={order._id}
                style={{
                  border: '1px solid #27272a',
                  borderRadius: '10px',
                  padding: '18px 20px',
                  background: '#09090b',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '12px',
                    flexWrap: 'wrap',
                    marginBottom: '10px',
                  }}
                >
                  <strong style={{ fontSize: '14px' }}>
                    Order #{String(order._id).slice(-8).toUpperCase()}
                  </strong>
                  <span style={{ fontSize: '13px', color: '#e4e4e7' }}>
                    {order.orderStatus || 'Pending'} ·{' '}
                    {order.paymentMethod || 'COD'} ·{' '}
                    {order.paymentStatus || 'Pending'}
                  </span>
                </div>

                <div
                  style={{
                    fontSize: '13px',
                    color: '#a1a1aa',
                    marginBottom: '8px',
                  }}
                >
                  Items:{' '}
                  {(order.items || [])
                    .map((it) => {
                      const sizeLabel = it.size ? `, Size: ${it.size}` : '';
                      return `${it.name || 'Item'} (x${it.quantity || 1}${sizeLabel})`;
                    })
                    .join(', ') || '—'}
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ fontSize: '14px', fontWeight: 700 }}>
                    Total: ${Number(order.totalAmount || 0).toFixed(2)}
                  </div>

                  {recipientEmail && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        flexWrap: 'wrap',
                        fontSize: '12px',
                        color: '#a1a1aa',
                      }}
                    >
                      <span>
                        Receipt sent to{' '}
                        <strong style={{ color: '#e4e4e7' }}>
                          {recipientEmail}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleResendEmail(order._id)}
                        disabled={resendingId === order._id}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '6px',
                          border: '1px solid #3f3f46',
                          background: '#18181b',
                          color: '#ffffff',
                          fontSize: '11px',
                          cursor:
                            resendingId === order._id
                              ? 'not-allowed'
                              : 'pointer',
                        }}
                      >
                        {resendingId === order._id
                          ? 'Sending...'
                          : 'Resend Email'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}