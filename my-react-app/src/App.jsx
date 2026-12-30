import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from 'react-router-dom';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { loadStripe } from '@stripe/stripe-js';
import { Elements } from '@stripe/react-stripe-js';
import CustomerChatWidget from './components/CustomerChatWidget.jsx';
import RagChatWidget from './components/RagChatWidget.jsx';
import Sidebar from './components/Sidebar.jsx';

import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import CartAddedBanner from './components/CartAddedBanner.jsx';

import Signup from './pages/Signup.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import AdminDashboard from './pages/admin/AdminDashboard.jsx';
import Profile from './pages/Profile.jsx';
import Contact from './pages/ContactX.jsx';
import Settings from './pages/Settings.jsx';
import MyOrders from './pages/MyOrders.jsx';

import Shop from './pages/Shop.jsx';
import ProductDetail from './pages/ProductDetail.jsx';
import Cart from './pages/Cart.jsx';
import Checkout from './pages/Checkout.jsx';
import NotFound from './pages/NotFound.jsx';

import Inventory from './pages/admin/Inventory.jsx';
import ManageProducts from './pages/admin/ManageProducts.jsx';
import Complaints from './pages/admin/Complaints.jsx';
import Orders from './pages/admin/Orders.jsx';
import PackedOrders from './pages/admin/PackedOrders.jsx';
import AdminAiHistory from './pages/admin/AdminAiHistory.jsx';

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
const stripeKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '';
const stripePromise = stripeKey ? loadStripe(stripeKey) : null;

const stripeOptions = {
  mode: 'payment',
  amount: 1000,
  currency: 'usd',
  appearance: {
    theme: 'night',
  },
};

function AdminRoute({ children }) {
  const token = localStorage.getItem('token');
  const role = localStorage.getItem('role');

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  if (role?.toLowerCase() !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}

function UserRoute({ children }) {
  const token = localStorage.getItem('token');
  const role = localStorage.getItem('role');

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  if (role?.toLowerCase() === 'admin') {
    return <Navigate to="/admin/dashboard" replace />;
  }

  return children;
}

function UserAiChatbotPage() {
  return (
    <div
      style={{
        display: 'flex',
        height: '100dvh',
        width: '100%',
        overflow: 'hidden',
        background: '#000000',
        color: '#ffffff',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ width: 'clamp(210px, 18vw, 260px)', flexShrink: 0, height: '100dvh' }}>
        <Sidebar docked />
      </div>

      <main
        style={{
          flex: 1,
          minWidth: 0,
          height: '100dvh',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          padding: '24px clamp(16px, 3vw, 32px)',
          boxSizing: 'border-box',
        }}
      >
        <header
          style={{
            flexShrink: 0,
            borderBottom: '1px solid #222222',
            paddingBottom: '16px',
            marginBottom: '20px',
          }}
        >
          <div
            style={{
              color: '#888888',
              fontSize: '11px',
              letterSpacing: '2px',
              fontWeight: 700,
            }}
          >
            NOVACHIC ASSISTANT
          </div>
          <h2 style={{ margin: '4px 0 0 0', fontSize: '24px', fontWeight: 700 }}>
            AI Chatbot & Saved History
          </h2>
        </header>

        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <RagChatWidget />
        </div>
      </main>
    </div>
  );
}

function CustomerChatGate() {
  const location = useLocation();
  const path = location.pathname;

  const isAuthPage = path === '/login' || path === '/signup';
  const isDedicatedChatPage = path === '/ai-chatbot';
  if (isAuthPage || isDedicatedChatPage) {
    return null;
  }

  return <CustomerChatWidget />;
}

function App() {
  const appRoutes = (
    <BrowserRouter>
      <Routes>
        {/* Public shop pages */}
        <Route path="/" element={<Shop />} />
        <Route path="/shop" element={<Shop />} />
        <Route path="/product/:id" element={<ProductDetail />} />
        <Route path="/cart" element={<Cart />} />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/contact" element={<Contact />} />

        {/* Authentication */}
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />

        {/* Admin dashboard & management pages */}
        <Route
          path="/admin/dashboard"
          element={
            <AdminRoute>
              <AdminDashboard />
            </AdminRoute>
          }
        />

        <Route
          path="/admin/inventory"
          element={
            <AdminRoute>
              <Inventory />
            </AdminRoute>
          }
        />

        <Route
          path="/admin/manage-products"
          element={
            <AdminRoute>
              <ManageProducts />
            </AdminRoute>
          }
        />

        <Route
          path="/admin/complaints"
          element={
            <AdminRoute>
              <Complaints />
            </AdminRoute>
          }
        />

        <Route
          path="/admin/orders"
          element={
            <AdminRoute>
              <Orders />
            </AdminRoute>
          }
        />

        <Route
          path="/admin/packed-orders"
          element={
            <AdminRoute>
              <PackedOrders />
            </AdminRoute>
          }
        />

        <Route
          path="/admin/ai-history"
          element={
            <AdminRoute>
              <AdminAiHistory />
            </AdminRoute>
          }
        />

        {/* Customer dashboard & orders */}
        <Route
          path="/dashboard"
          element={
            <UserRoute>
              <Dashboard />
            </UserRoute>
          }
        />

        <Route
          path="/orders"
          element={
            <UserRoute>
              <MyOrders />
            </UserRoute>
          }
        />

        <Route
          path="/my-orders"
          element={
            <UserRoute>
              <MyOrders />
            </UserRoute>
          }
        />

        {/* Customer AI Chatbot */}
        <Route
          path="/ai-chatbot"
          element={
            <UserRoute>
              <UserAiChatbotPage />
            </UserRoute>
          }
        />

        {/* Customer pages */}
        <Route
          path="/profile"
          element={
            <UserRoute>
              <Profile />
            </UserRoute>
          }
        />

        <Route
          path="/settings"
          element={
            <UserRoute>
              <Settings />
            </UserRoute>
          }
        />

        {/* Unknown page */}
        <Route path="*" element={<NotFound />} />
      </Routes>

      <CustomerChatGate />
      <CartAddedBanner />
      <ToastContainer
        position="top-right"
        autoClose={3500}
        hideProgressBar={false}
        newestOnTop
        closeOnClick
        pauseOnHover
        theme="dark"
        style={{ zIndex: 99999 }}
      />
    </BrowserRouter>
  );

  return (
    <GoogleOAuthProvider clientId={googleClientId}>
      {stripePromise ? (
        <Elements stripe={stripePromise} options={stripeOptions}>
          {appRoutes}
        </Elements>
      ) : (
        appRoutes
      )}
    </GoogleOAuthProvider>
  );
}

export default App;