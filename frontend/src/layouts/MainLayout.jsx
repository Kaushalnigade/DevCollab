import { Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

function MainLayout() {
  const { isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b px-6 py-4">
        <h1 className="text-xl font-bold">
          DevCollab
        </h1>

        {isAuthenticated && (
          <button
            onClick={handleLogout}
            className="rounded bg-black px-4 py-2 text-white"
          >
            Logout
          </button>
        )}
      </header>

      <main className="p-6">
        <Outlet />
      </main>
    </div>
  );
}

export default MainLayout;