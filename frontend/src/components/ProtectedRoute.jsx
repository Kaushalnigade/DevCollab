import { Navigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

function ProtectedRoute({ children }) {
    const { isAuthenticated, checking } = useAuth();

    if (checking) {
        return (
            <p role="status" className="p-6 text-sm text-muted-foreground">
                Checking your session…
            </p>
        );
    }

    if (!isAuthenticated) {
        return <Navigate to="/login" replace />;
    }

    return children;
}

export default ProtectedRoute;
