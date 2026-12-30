// Backend address for the whole app. Set VITE_API_URL in .env to change it;
// this is the only place with a fallback.
export const BACKEND_URL = (
  import.meta.env.VITE_API_URL || "http://127.0.0.1:5000"
).replace(/\/+$/, "");

export const API_URL = `${BACKEND_URL}/api`;
