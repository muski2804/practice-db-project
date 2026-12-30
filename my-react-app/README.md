# NovaChic — Frontend (my-react-app)

React 19 + Vite storefront and admin panel for NovaChic. It talks to the Express API in [`../server`](../server/README.md).

## Requirements

- Node.js 20+
- The backend running on `http://127.0.0.1:5000` (see the server README)

## Setup

```bash
cd my-react-app
npm install
npm run dev        # http://localhost:5173
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Lint with oxlint |

### Environment variables (optional)

Create `my-react-app/.env.local`:

```
VITE_GOOGLE_CLIENT_ID=your-google-oauth-client-id
VITE_STRIPE_PUBLISHABLE_KEY=pk_test_xxx
VITE_API_URL=http://127.0.0.1:5000
```

Note: most files still call the API at the hard-coded `http://127.0.0.1:5000` (see `src/api/axios.js`, `src/services/api.js` and the chat components); only the Inventory page reads `VITE_API_URL`. To use another backend address, change it in those places.

The dev server must run on port 5173 (`localhost` or `127.0.0.1`), because that is the origin the backend allows through CORS. For other origins set `FRONTEND_URL` in the server `.env`.

## Logging in

- **Customers:** sign up at `/signup`, or use Google sign-in.
- **Admins:** sign up with a username like `adm_sec_owner1` (`adm_sec_` + 6 or more lowercase letters/digits), then log in at `/login` like any user — the role in the token sends you to the admin panel (`/admin/*`).

The JWT is kept in `localStorage` (`token`, `role`, `user`) and sent as `Authorization: Bearer <token>` by the axios instance in `src/api/axios.js`. A 401 response clears it.

## Pages

| Area | Routes |
| --- | --- |
| Shop | `/`, `/shop`, `/product/:id`, `/cart`, `/checkout` |
| Account | `/login`, `/signup`, `/dashboard`, `/profile`, `/settings`, `/my-orders`, `/contact` |
| AI assistant | `/ai-chatbot` (full page), plus the floating chat widget |
| Admin | `/admin/dashboard`, `/admin/inventory`, `/admin/manage-products`, `/admin/orders`, `/admin/packed-orders`, `/admin/complaints`, `/admin/ai-history` |

## Project layout

```
src/
  App.jsx                routes and route guards (AdminRoute / UserRoute)
  api/axios.js           axios instance with token + error toasts
  services/api.js        second axios instance (older code paths)
  redux/                 cart and product slices
  components/
    RagChatWidget.jsx    full-page AI chat with saved history (customer & admin)
    CustomerChatWidget.jsx floating chat bubble
    Assistant.jsx        alternative chat panel
    Sidebar.jsx, ProductCard.jsx, CardCheckoutForm.jsx …
  pages/                 customer pages
  pages/admin/           admin pages (AdminAiHistory.jsx = admin AI chat)
```

## Using the AI assistant

All chat UIs send `POST /api/rag/chat` with `{ sessionId, prompt }` and the token if logged in.

- **Customers** ask about products ("do you have a wool coat under 200?"). Matching products show as buttons that open `/product/:id`. Logged-in users get their past chats in the history sidebar; guests can chat but nothing is kept.
- **Admins** (in `/admin/ai-history` or the chat on the admin dashboard) can also:
  - add a product in one message:
    `Add product: Classic Wool Coat | Price: 190 | Category: Coats | Description: Warm winter coat | Stock: 10`
  - or type `add a new product` and answer the questions one by one (`skip` for category/description, `cancel` to stop);
  - ask for live numbers: pending orders, top customers, low stock, total products.

  A created product appears right away in Inventory and the shop, and the reply links to it.

See the server README for how retrieval and generation work.
