import { useState } from "react";
import { AuthContext } from "./AuthContext";

export const AuthProvider = ({ children }) => {
    const [token, setToken] = useState(() => sessionStorage.getItem("token"));

    const login = (newToken) => {
        sessionStorage.setItem("token", newToken);
        localStorage.removeItem("token");
        setToken(newToken);
    };

    const logout = () => {
        sessionStorage.removeItem("token");
        localStorage.removeItem("token");
        setToken(null);
    };

    return (
        <AuthContext.Provider
            value={{
                token,
                login,
                logout,
                isAuthenticated: !!token,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};
