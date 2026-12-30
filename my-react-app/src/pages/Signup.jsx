import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api/axios';

export default function Signup() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSignup = async (e) => {
    e.preventDefault();
    setError('');

    const cleanPhone = contact.replace(/\D/g, '');
    if (cleanPhone.length !== 11) {
      const msg = 'Contact number must be exactly 11 digits (e.g. 03001234567).';
      setError(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);

    try {
      const { data } = await api.post('/auth/signup', {
        name: name.trim(),
        username: username.trim(),
        email: email.trim(),
        phone: cleanPhone,
        contact: cleanPhone,
        password,
        role: 'user',
      });

      if (data?.user) {
        localStorage.setItem('email', data.user.email || email.trim());
        localStorage.setItem('phone', data.user.phone || cleanPhone);
      }

      toast.success('Welcome to NovaChic Atelier! Account created successfully.');
      navigate('/login');
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.response?.data?.error ||
        err.message ||
        'Registration failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="auth-container"
      style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        minHeight: '100vh',
        background: '#fcfbfa',
      }}
    >
      <div
        className="auth-card"
        style={{
          background: '#fff',
          padding: '40px',
          borderRadius: '16px',
          boxShadow: '0 4px 20px rgba(0,0,0,0.06)',
          width: '100%',
          maxWidth: '440px',
        }}
      >
        {/* Brand Header */}
        <div style={{ textAlign: 'center', marginBottom: '25px' }}>
          <h1 style={{ color: '#6b4b37', margin: 0, fontSize: '28px', letterSpacing: '1px' }}>
            ✦ NovaChic
          </h1>
          <p
            style={{
              color: '#8c7a6b',
              fontSize: '13px',
              marginTop: '6px',
              textTransform: 'uppercase',
              letterSpacing: '1px',
            }}
          >
            Minimalist High-Fashion Atelier
          </p>
        </div>

        <h2 style={{ color: '#2c1e14', fontSize: '20px', marginBottom: '15px' }}>Join the Club</h2>

        {error && (
          <div
            style={{
              background: '#fee',
              color: '#c00',
              padding: '10px',
              borderRadius: '6px',
              marginBottom: '15px',
              fontSize: '13px',
            }}
          >
            {error}
          </div>
        )}

        <form className="auth-form" onSubmit={handleSignup}>
          <div className="auth-field" style={{ marginBottom: '16px' }}>
            <label
              style={{
                display: 'block',
                color: '#2c1e14',
                fontWeight: 'bold',
                marginBottom: '6px',
                fontSize: '14px',
              }}
            >
              Full Name
            </label>
            <input
              type="text"
              placeholder="Enter your full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid #ddd',
                fontSize: '14px',
              }}
            />
          </div>

          <div className="auth-field" style={{ marginBottom: '16px' }}>
            <label
              style={{
                display: 'block',
                color: '#2c1e14',
                fontWeight: 'bold',
                marginBottom: '6px',
                fontSize: '14px',
              }}
            >
              Username
            </label>
            <input
              type="text"
              placeholder="Choose a unique username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid #ddd',
                fontSize: '14px',
              }}
            />
          </div>

          <div className="auth-field" style={{ marginBottom: '16px' }}>
            <label
              style={{
                display: 'block',
                color: '#2c1e14',
                fontWeight: 'bold',
                marginBottom: '6px',
                fontSize: '14px',
              }}
            >
              Email Address
            </label>
            <input
              type="email"
              placeholder="user@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid #ddd',
                fontSize: '14px',
              }}
            />
          </div>

          <div className="auth-field" style={{ marginBottom: '16px' }}>
            <label
              style={{
                display: 'block',
                color: '#2c1e14',
                fontWeight: 'bold',
                marginBottom: '6px',
                fontSize: '14px',
              }}
            >
              Contact Number
            </label>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={11}
              pattern="[0-9]{11}"
              placeholder="03001234567"
              value={contact}
              onChange={(e) => {
                const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 11);
                setContact(digitsOnly);
              }}
              required
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid #ddd',
                fontSize: '14px',
              }}
            />
          </div>

          <div className="auth-field" style={{ marginBottom: '25px' }}>
            <label
              style={{
                display: 'block',
                color: '#2c1e14',
                fontWeight: 'bold',
                marginBottom: '6px',
                fontSize: '14px',
              }}
            >
              Password
            </label>
            <input
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid #ddd',
                fontSize: '14px',
              }}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="auth-submit"
            style={{
              width: '100%',
              background: '#6b4b37',
              color: '#fff',
              border: 'none',
              padding: '12px',
              borderRadius: '8px',
              fontWeight: 'bold',
              fontSize: '15px',
              cursor: 'pointer',
            }}
          >
            {loading ? 'Registering...' : 'Join NovaChic'}
          </button>
        </form>

        <p
          className="auth-switch"
          style={{ textAlign: 'center', marginTop: '20px', fontSize: '14px', color: '#666' }}
        >
          Already a member?{' '}
          <Link to="/login" style={{ color: '#6b4b37', fontWeight: 'bold', textDecoration: 'none' }}>
            Log in here
          </Link>
        </p>
      </div>
    </div>
  );
}