# NovaChic — Backend (server)

Express 5 + MongoDB (Mongoose 9) API for the NovaChic fashion store: auth, products, orders, Stripe payments, complaints and an AI shopping/admin assistant built on RAG (retrieval-augmented generation).

## Requirements

- Node.js 20+ (uses the built-in `fetch`)
- MongoDB 6+ (local or Atlas)
- A Stripe test key (the server refuses to start without `STRIPE_SECRET_KEY`)
- For the AI assistant: a Gemini API key and/or an OpenRouter API key

## Setup

```bash
cd server
npm install
cp .env.example .env      # then fill in the values
npm run dev               # nodemon, http://localhost:5000
```

Other scripts:

| Script | What it does |
| --- | --- |
| `npm start` | Run without nodemon |
| `npm run ingest` | Re-index every active product into the RAG chunk store and remove stale chunks |
| `npm run seed` | Create 20 sample products through the API (server must be running; set `ADMIN_TOKEN` in `.env` to an admin JWT) |

Health check: `GET http://localhost:5000/api/health`

## Environment variables

See [.env.example](.env.example) for the full list. The important ones:

| Variable | Required | Notes |
| --- | --- | --- |
| `MONGO_URI` | yes | MongoDB connection string |
| `JWT_SECRET` | yes | Signs login tokens |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | yes | Payments and webhook |
| `FRONTEND_URL` | no | Extra CORS origin (localhost:5173 is always allowed) |
| `GEMINI_API_KEY` | for AI | Chat model and embeddings |
| `OPENROUTER_API_KEY` | for AI | Alternative chat model; embedding fallback |
| `EMBEDDING_DIMENSIONS` | no | Vector size, default 768. Change it only together with `npm run ingest` |
| `SMTP_*`, `EMAIL_FROM` | no | Order emails |
| `GOOGLE_CLIENT_ID` | no | Google sign-in |

Without any AI key the chat still answers with a basic keyword search result, and admin stats fall back to a plain summary.

## Admin accounts

The user model turns a username of the form `adm_sec_` + at least 6 lowercase letters/digits (for example `adm_sec_owner1`) into an admin at signup. Any other username containing `admin` or `root` is rejected.

## Project layout

```
src/
  index.js               app setup, routes, startup RAG warm-up
  config/db.js           Mongo connection
  middleware/            JWT auth (protect / optionalProtect / adminOnly), uploads
  models/                User, Product, Order, Complaint, Category, Message (chat), Chunk (RAG)
  routes/ + controllers/ REST endpoints
  services/
    aiClients.js         LLM + embedding calls, hybrid vector/keyword search
    ragChat.js           chat turn: admin add-product flow, stats, RAG answer
    ragIngest.js         split text into chunks, embed, store
    productRagService.js keep product chunks in sync with the catalog
    ragChunker.js        chunking, Reciprocal Rank Fusion, product graph text
    emailService.js      order emails
  scripts/               ingestCatalog.js, seed.js
```

## Main API routes

All routes are under `/api`. 🔒 = needs `Authorization: Bearer <token>`, 👑 = admin only.

| Area | Routes |
| --- | --- |
| Auth | `POST /auth/signup`, `POST /auth/login`, `POST /auth/google` |
| Products | `GET /products`, `GET /products/:id`, 👑 `POST /products` (multipart, `images`/`image`), 👑 `PUT /products/:id`, 👑 `PATCH /products/soft-delete/:id`, 👑 `DELETE /products/hard-delete/:id` |
| Orders | `POST /orders` (guest or logged in), 🔒 `GET /orders/my`, 🔒 `GET /orders` (own orders; admins see all), 👑 `PUT /orders/:id/status \| pack \| delivery \| complete \| cancel` |
| Payments | `POST /payments/create-intent`, `POST /webhooks/stripe` (raw body, Stripe signature) |
| Complaints | `POST /complaints`, `GET /complaints`, `PATCH /complaints/mark-read`, `PATCH /complaints/:id/status \| resolve` (⚠️ the read/update routes currently have no auth check) |
| Categories | `GET /categories`, 👑 `POST/PUT/DELETE /categories` |
| AI chat | `POST /rag/chat`, 🔒 `GET /rag/my-sessions[/:sessionId]`, 👑 `GET /rag/sessions[/:sessionId]`, 👑 `POST /rag/ingest` |

## How the AI assistant (RAG) works

`POST /api/rag/chat` with `{ sessionId, prompt }`. The token is optional: guests can chat but get no saved history. The user is identified only from the token, never from the request body.

1. **Retrieval.** Every product is stored as text chunks (`chunks` collection) with an embedding vector. A question is embedded and compared with cosine similarity (dense search). In parallel a keyword search runs over chunks and the `products` collection (sparse search). The two rankings are merged with Reciprocal Rank Fusion.
2. **Live data.** Matched products are reloaded from MongoDB, so price and stock in the answer are current and deleted products are dropped.
3. **Generation.** The context, live product data and recent conversation go to the LLM (Gemini or OpenRouter, OpenAI-compatible API). If no model is reachable, a keyword-based fallback answer is returned.
4. **History.** Each turn is saved in `messages`, scoped by role (`guest` / `user` / `admin`), so users never see admin chats and the other way round.

Product chunks are kept in sync automatically: on create/update/delete through the API, on products created from the admin chat, and at server startup (only products changed since their last indexing are re-embedded, to save embedding quota). Run `npm run ingest` after changing the embedding model or `EMBEDDING_DIMENSIONS`.

### Admin chat features

Logged in as admin, the same endpoint also handles:

- **Add a product.** In one message:
  `Add product: Classic Wool Coat | Price: 190 | Category: Coats | Description: Warm winter coat | Stock: 10`
  (name, price and stock are required; category defaults to *Fashion*). Without labels, values separated by `|` are read in the order name | price | category | description | stock, e.g. `Knitted Cardigan | 100 | Shirts | Soft knit | 5` (with or without `Add product:` in front). Roman Urdu such as `product add karo` also starts the flow. Or step by step: type `add a new product` and the assistant asks for name → price → category → description → stock. Category and description accept `skip`; `cancel` stops. The product is saved to MongoDB, indexed for RAG, and the reply links to it in Inventory. A product with the same name is not duplicated.
- **Live stats.** Questions like "how many pending orders?", "top customers", "low stock" or "total products" are answered from live MongoDB counts.
- Admins cannot place customer orders from the chat.

## Troubleshooting

- **`STRIPE_SECRET_KEY is missing`** at startup: add a Stripe test key to `.env`.
- **`[RAG] Embed API 429 cooldown active`**: the embedding quota is used up. Search falls back to keywords until the cooldown ends; add `OPENROUTER_API_KEY` for an embedding fallback.
- **Chat answers "AI assistant is temporarily unavailable"**: no chat model key is set or the provider failed. Check `GEMINI_API_KEY` / `OPENROUTER_API_KEY` and the server log.
