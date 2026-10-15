
import { Link, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

function MainLayout() {
  const { isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b bg-white px-6 py-4 shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <Link to="/" className="text-xl font-bold text-blue-600">
            DevCollab
          </Link>

          <nav className="flex flex-wrap items-center gap-4 text-sm font-medium">
            <Link to="/" className="text-gray-700 hover:text-blue-600">
              Home
            </Link>

            {isAuthenticated ? (
              <>
                <Link
                  to="/dashboard"
                  className="text-gray-700 hover:text-blue-600"
                >
                  Dashboard
                </Link>

                <Link
                  to="/teams"
                  className="text-gray-700 hover:text-blue-600"
                >
                  Teams
                </Link>

                <Link
                  to="/invitations"
                  className="text-gray-700 hover:text-blue-600"
                >
                  Invitations
                </Link>

                <Link
                  to="/notifications"
                  className="text-gray-700 hover:text-blue-600"
                >
                  Notifications
                </Link>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg bg-black px-4 py-2 text-white transition hover:bg-gray-800"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="text-gray-700 hover:text-blue-600"
                >
                  Login
                </Link>

                <Link
                  to="/register"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-white transition hover:bg-blue-700"
                >
                  Register
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl p-6">
        <Outlet />
      </main>
    </div>
  );
}

export default MainLayout;
