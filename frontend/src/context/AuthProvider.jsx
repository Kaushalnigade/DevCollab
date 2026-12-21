import { useCallback, useEffect, useRef, useState } from "react";
import { AuthContext } from "./AuthContext";
import api from "../services/api";
import { accessTokenExpiry, AUTH_REJECTED } from "../utils/authSession";

export const AuthProvider = ({ children }) => {
    const [session, setSession] = useState(() => {
        const token = sessionStorage.getItem("token");
        return accessTokenExpiry(token) ? { token, checking: true } : null;
    });
    const token = session?.token || null;
    const checking = session?.checking || false;
    const active = useRef(token);

    const login = useCallback((newToken) => {
        if (!accessTokenExpiry(newToken)) return false;
        active.current = newToken;
        sessionStorage.setItem("token", newToken);
        localStorage.removeItem("token");
        setSession({ token: newToken });
        return true;
    }, []);

    const logout = useCallback(() => {
        active.current = null;
        sessionStorage.removeItem("token");
        localStorage.removeItem("token");
        setSession(null);
    }, []);

    useEffect(() => {
        const onRejected = (event) => {
            if (event.detail === active.current) logout();
        };
        window.addEventListener(AUTH_REJECTED, onRejected);
        if (!active.current) sessionStorage.removeItem("token");
        return () => window.removeEventListener(AUTH_REJECTED, onRejected);
    }, [logout]);

    useEffect(() => {
        if (!token) return;
        const expire = () => {
            if (active.current === token) logout();
        };
        const expiry = accessTokenExpiry(token);
        const timer = setTimeout(expire, expiry ? expiry - Date.now() : 0);
        const onVisible = () => {
            if (!accessTokenExpiry(token)) expire();
        };
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [token, logout]);

    useEffect(() => {
        if (!token || !checking) return;
        const controller = new AbortController();
        api.get("/auth/me", {
            signal: controller.signal,
            timeout: 10000,
            headers: { Authorization: "Bearer " + token },
        })
            .then(() => {
                if (!controller.signal.aborted && active.current === token) setSession({ token });
            })
            .catch(() => {
                if (!controller.signal.aborted && active.current === token) logout();
            });
        return () => controller.abort();
    }, [token, checking, logout]);

    return (
        <AuthContext.Provider
            value={{
                token: checking ? null : token,
                login,
                logout,
                checking,
                isAuthenticated: Boolean(token && !checking),
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};
