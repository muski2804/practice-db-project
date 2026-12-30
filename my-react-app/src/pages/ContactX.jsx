import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import Sidebar from '../components/Sidebar';
import { BACKEND_URL } from "../config.js";

const API_BASE = `${BACKEND_URL}/api/complaints`;

function readStoredUser() {
  try {
    const raw =
      localStorage.getItem('user') ||
      localStorage.getItem('authUser') ||
      localStorage.getItem('currentUser');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export default function Contact() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const user = readStoredUser();
    if (user?.name) setName(user.name);
    if (user?.email) setEmail(user.email);
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();

    const trimmedSubject = subject.trim();
    const trimmedMessage = message.trim();
    if (!trimmedSubject || !trimmedMessage) {
      toast.error('Please fill in both subject and message.');
      return;
    }

    const user = readStoredUser();
    const token = localStorage.getItem('token');
    const resolvedName = (name.trim() || user?.name || 'Customer').trim();
    const resolvedEmail = (email.trim() || user?.email || '').trim();

    if (!resolvedEmail) {
      toast.error('Please enter your email address so we can reply.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(API_BASE, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: JSON.stringify({
          userId: user?._id || user?.id || null,
          name: resolvedName,
          email: resolvedEmail,
          subject: trimmedSubject,
          message: trimmedMessage,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || `HTTP ${res.status}`);
      }

      toast.success('Message sent! Our support team will review it.');
      window.dispatchEvent(new Event('complaints:updated'));
      setSubmitted(true);
    } catch (err) {
      toast.error(err.message || 'Could not submit your complaint.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#fcfbfa', color: '#2c1e14', fontFamily: 'sans-serif' }}>
      <Sidebar />
      <main style={{ padding: '35px', flex: 1, marginLeft: '260px', boxSizing: 'border-box', background: '#fcfbfa' }}>
        <header className="page-header" style={{ marginBottom: '25px', borderBottom: '1px solid #e5e5e5', paddingBottom: '20px' }}>
          <span className="sub-heading" style={{ color: '#8c7a6b', fontSize: '12px', fontWeight: 'bold', letterSpacing: '1px', textTransform: 'uppercase' }}>
            CUSTOMER CARE & ATELIER
          </span>
          <h2 style={{ color: '#2c1e14', margin: '5px 0 0 0', fontSize: '24px' }}>Contact NovaChic</h2>
        </header>

        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '30px', maxWidth: '1000px' }}>
          <div className="content-card" style={{ background: '#fff', padding: '30px', borderRadius: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.04)', border: '1px solid #eee' }}>
            <h3 style={{ color: '#4a3525', marginTop: 0, marginBottom: '8px' }}>Send Us a Message</h3>
            <p style={{ color: '#777', fontSize: '14px', marginBottom: '20px' }}>
              Have questions regarding your order, custom sizing, or luxury edits? Reach out to our concierge team.
            </p>

            {submitted ? (
              <div style={{ background: '#f5efe6', padding: '20px', borderRadius: '8px', textAlign: 'center' }}>
                <h4 style={{ color: '#6b4b37', margin: '0 0 8px 0' }}>Message Sent!</h4>
                <p style={{ color: '#555', fontSize: '14px', margin: 0 }}>
                  Thank you for contacting NovaChic. Our team will respond within 24 hours.
                </p>
                <button
                  onClick={() => {
                    setSubmitted(false);
                    setSubject('');
                    setMessage('');
                  }}
                  style={{ marginTop: '15px', background: '#6b4b37', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form className="auth-form" onSubmit={handleSubmit}>
                <div className="auth-field" style={{ marginBottom: '15px' }}>
                  <label style={{ display: 'block', color: '#2c1e14', fontWeight: 'bold', marginBottom: '5px', fontSize: '14px' }}>
                    Name
                  </label>
                  <input
                    type="text"
                    placeholder="Your full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #ddd', background: '#fff', color: '#000', boxSizing: 'border-box' }}
                  />
                </div>

                <div className="auth-field" style={{ marginBottom: '15px' }}>
                  <label style={{ display: 'block', color: '#2c1e14', fontWeight: 'bold', marginBottom: '5px', fontSize: '14px' }}>
                    Email
                  </label>
                  <input
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #ddd', background: '#fff', color: '#000', boxSizing: 'border-box' }}
                  />
                </div>

                <div className="auth-field" style={{ marginBottom: '15px' }}>
                  <label style={{ display: 'block', color: '#2c1e14', fontWeight: 'bold', marginBottom: '5px', fontSize: '14px' }}>
                    Subject
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., Order Inquiry / Sizing Help"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    required
                    style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #ddd', background: '#fff', color: '#000', boxSizing: 'border-box' }}
                  />
                </div>

                <div className="auth-field" style={{ marginBottom: '20px' }}>
                  <label style={{ display: 'block', color: '#2c1e14', fontWeight: 'bold', marginBottom: '5px', fontSize: '14px' }}>
                    Message
                  </label>
                  <textarea
                    rows="5"
                    placeholder="Write your message here..."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    required
                    style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #ddd', fontFamily: 'inherit', background: '#fff', color: '#000', boxSizing: 'border-box' }}
                  />
                </div>

                <button
                  type="submit"
                  className="auth-submit"
                  disabled={submitting}
                  style={{
                    background: '#6b4b37',
                    color: '#fff',
                    border: 'none',
                    padding: '12px 25px',
                    borderRadius: '6px',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    opacity: submitting ? 0.65 : 1,
                    fontWeight: 'bold',
                  }}
                >
                  {submitting ? 'Sending...' : 'Send Message'}
                </button>
              </form>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div className="content-card" style={{ background: '#fff', padding: '25px', borderRadius: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.04)', border: '1px solid #eee' }}>
              <h4 style={{ color: '#2c1e14', marginTop: 0, marginBottom: '10px' }}>Flagship Store</h4>
              <p style={{ color: '#666', fontSize: '14px', margin: 0, lineHeight: '1.6' }}>
                NovaChic Atelier<br />
                Fashion District, Block 4<br />
                Lahore, Pakistan
              </p>
            </div>

            <div className="content-card" style={{ background: '#fff', padding: '25px', borderRadius: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.04)', border: '1px solid #eee' }}>
              <h4 style={{ color: '#2c1e14', marginTop: 0, marginBottom: '10px' }}>Direct Support</h4>
              <p style={{ color: '#666', fontSize: '14px', margin: '0 0 8px 0' }}>
                <strong>Phone:</strong> +92 (042) 111-NOVA
              </p>
              <p style={{ color: '#666', fontSize: '14px', margin: 0 }}>
                <strong>Email:</strong> support@novachic.com
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}