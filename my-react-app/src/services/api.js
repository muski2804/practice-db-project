import axios from "axios";
import { toast } from "react-toastify";
import { BACKEND_URL } from "../config.js";

const API = axios.create({
  baseURL: `${BACKEND_URL}/api`,
});

API.interceptors.request.use((config) => {
  const token =
    localStorage.getItem("token") ||
    localStorage.getItem("authToken") ||
    localStorage.getItem("accessToken");

  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

API.interceptors.response.use(
  (response) => response,
  (error) => {
    const message = error?.response?.data?.message || error?.response?.data?.error;
    if (error?.response?.status === 401 && message) {
      toast.error(message);
    }
    return Promise.reject(error);
  }
);

export default API;