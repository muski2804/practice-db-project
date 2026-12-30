# NovaChic

Full-stack fashion store with an AI shopping and admin assistant.

| Part | Folder | Stack | Docs |
| --- | --- | --- | --- |
| Backend API | [`server/`](server/) | Node.js, Express 5, MongoDB/Mongoose 9, Stripe, Gemini/OpenRouter (RAG) | [server/README.md](server/README.md) |
| Frontend | [`my-react-app/`](my-react-app/) | React 19, Vite, Redux Toolkit, React Router | [my-react-app/README.md](my-react-app/README.md) |

## Quick start

```bash
# 1. Backend
cd server
npm install
cp .env.example .env     # set MONGO_URI, JWT_SECRET, STRIPE_SECRET_KEY, GEMINI_API_KEY …
npm run dev              # http://localhost:5000

# 2. Frontend (new terminal)
cd my-react-app
npm install
npm run dev              # http://localhost:5173
```

Optional: `cd server && npm run ingest` re-indexes all products for the AI assistant (the server also does this on startup for changed products).
