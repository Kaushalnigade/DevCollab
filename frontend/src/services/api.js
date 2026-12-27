import axios from "axios";
import { rejectSession } from "../utils/authSession";

const baseURL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
export const WORKSPACE_READ_TIMEOUT = 10_000;
export const SOCKET_URL =
    import.meta.env.VITE_SOCKET_URL || new URL(baseURL, window.location.origin).origin;

const api = axios.create({ baseURL });
api.interceptors.request.use((config) => {
    const token = sessionStorage.getItem("token");
    if (token && !config.anonymous && !config.headers.Authorization) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});
api.interceptors.response.use(undefined, (error) => {
    const authorization = error.config?.headers?.Authorization;
    if (
        error.response?.status === 401 &&
        !error.config?.anonymous &&
        authorization?.startsWith("Bearer ")
    ) {
        rejectSession(authorization.slice(7));
    }
    return Promise.reject(error);
});

export default api;
