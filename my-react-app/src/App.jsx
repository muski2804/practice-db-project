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
import { SpeedInsights } from '@vercel/speed-insights/react';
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
  // RagChatWidget lays out the whole page itself (nav sidebar, saved history,
  // thread and composer), so it is not wrapped in another header or padding:
  // that pushed the composer below the screen.
  return (
    <RagChatWidget
      sidebar={({ close, isCompact }) => (
        <Sidebar docked onClose={isCompact ? close : null} />
      )}
    />
  );
}

function CustomerChatGate() {
  const location = useLocation();
  const path = location.pathname;

  const isAuthPage = path === '/login' || path === '/signup';
  // Full-page chat screens have their own composer; the floating widget would cover it.
  const isDedicatedChatPage = path === '/ai-chatbot' || path === '/admin/ai-history';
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
      <SpeedInsights />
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