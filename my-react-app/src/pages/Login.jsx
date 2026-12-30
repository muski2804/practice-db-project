import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { GoogleLogin } from '@react-oauth/google';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { syncCartWithUser } from '../redux/cartSlice';

export default function Login() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const completeSessionLogin = (data, fallbackUsername = '') => {
    const userObj = data.user || {
      _id: data._id || data.userId || '',
      name: data.name || data.username || fallbackUsername,
      username: data.username || fallbackUsername,
      email: data.email || '',
      phone: data.phone || '',
      address: data.address || '',
      role: data.role || 'user',
    };

    const resolvedUsername = userObj.username || fallbackUsername || userObj.email || '';
    const resolvedRole = (userObj.role || data.role || 'user').toLowerCase();

    localStorage.setItem('token', data.token);
    localStorage.setItem('role', userObj.role || data.role || 'user');
    localStorage.setItem('username', resolvedUsername);
    localStorage.setItem('email', userObj.email || '');
    localStorage.setItem('phone', userObj.phone || '');
    localStorage.setItem('user', JSON.stringify(userObj));

    dispatch(syncCartWithUser());

    toast.success(`Welcome back, ${userObj.name || resolvedUsername || 'Member'}!`);

    if (resolvedRole === 'admin' || resolvedUsername.startsWith('adm_sec_')) {
      navigate('/admin/dashboard', { replace: true });
    } else {
      navigate('/shop', { replace: true });
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const { data } = await api.post('/auth/login', { username, password });
      completeSessionLogin(data, username);
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.message ||
        'Login failed. Please check your credentials.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    setError('');
    setLoading(true);

    try {
      if (!credentialResponse?.credential) {
        throw new Error('Google credential was not received.');
      }

      const { data } = await api.post('/auth/google', {
        credential: credentialResponse.credential,
      });

      completeSessionLogin(data, data.user?.email || '');
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.message ||
        'Google sign-in failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleError = () => {
    const msg = 'Google login was cancelled or failed.';
    setError(msg);
    toast.error(msg);
  };

  const handleQuickAdminFill = () => {
    setUsername('adm_sec_admin123');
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

        <h2 style={{ color: '#2c1e14', fontSize: '20px', marginBottom: '15px' }}>Sign In</h2>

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

        <form className="auth-form" onSubmit={handleLogin}>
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
              placeholder="Enter your username (or adm_sec_... for admin)"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid #ddd',
                fontSize: '14px',
                boxSizing: 'border-box',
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
                boxSizing: 'border-box',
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
            {loading ? 'Authenticating...' : 'Sign In'}
          </button>
        </form>

        {/* Divider & Google Sign-In */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            margin: '18px 0',
            color: '#999',
            fontSize: '12px',
          }}
        >
          <div style={{ flex: 1, height: '1px', background: '#e5e5e5' }} />
          <span>OR</span>
          <div style={{ flex: 1, height: '1px', background: '#e5e5e5' }} />
        </div>

        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <GoogleLogin
            onSuccess={handleGoogleSuccess}
            onError={handleGoogleError}
            width="360"
          />
        </div>

        {/* Footer Links & Admin Quick Switch */}
        <div
          style={{
            textAlign: 'center',
            marginTop: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            fontSize: '14px',
          }}
        >
          <p style={{ color: '#666', margin: 0 }}>
            New member?{' '}
            <Link to="/signup" style={{ color: '#6b4b37', fontWeight: 'bold', textDecoration: 'none' }}>
              Create an account
            </Link>
          </p>
          <p style={{ color: '#666', margin: 0 }}>
            <button
              type="button"
              onClick={handleQuickAdminFill}
              style={{
                background: 'none',
                border: 'none',
                color: '#2563eb',
                fontWeight: 'bold',
                cursor: 'pointer',
                fontSize: '14px',
                textDecoration: 'underline',
                padding: 0,
              }}
            >
              Login as Admin (Auto-fill `adm_sec_`)
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}