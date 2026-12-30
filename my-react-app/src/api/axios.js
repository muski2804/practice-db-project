import axios from "axios";
import { toast } from "react-toastify";
import { BACKEND_URL } from "../config.js";

const api = axios.create({
  baseURL: `${BACKEND_URL}/api`,
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => {
    if (response.config?.showSuccessToast && response.data?.message) {
      toast.success(response.data.message);
    }
    return response;
  },
  (error) => {
    const status = error.response?.status;
    const message =
      error.response?.data?.message ||
      error.message ||
      "Request failed. Please try again.";

    const url = error.config?.url || "";
    if (status === 401 && !url.includes("/auth/login") && !url.includes("/auth/signup")) {
      localStorage.removeItem("token");
      localStorage.removeItem("role");
      localStorage.removeItem("user");
    }

    if (!error.config?.skipErrorToast) {
      toast.error(message);
    }

    return Promise.reject(error);
  }
);

export default api;