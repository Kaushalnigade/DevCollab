
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence } from "motion/react";
import PageTransition from "../components/PageTransition";import { useAuth } from "../hooks/useAuth";

function MainLayout() {
  const location = useLocation();
  const { isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const navLinkClass =
    "rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors duration-200 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";

  return (
    <div className="min-h-screen bg-page text-text-primary">
      <header className="sticky top-0 z-40 border-b border-border-subtle bg-white/90 shadow-sm backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link
            to="/"
            className="group flex items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-600"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-lg font-bold text-white shadow-md shadow-indigo-200 transition duration-200 group-hover:rotate-3 group-hover:scale-105">
              D
            </span>
            <span className="text-xl font-bold tracking-tight text-slate-900">
              Dev<span className="text-brand-600">Collab</span>
            </span>
          </Link>

          <nav
            aria-label="Main navigation"
            className="flex flex-wrap items-center gap-1"
          >
            <Link to="/" className={navLinkClass}>
              Home
            </Link>

            {isAuthenticated ? (
              <>
                <Link to="/dashboard" className={navLinkClass}>
                  Dashboard
                </Link>

                <Link to="/teams" className={navLinkClass}>
                  Teams
                </Link>

                <Link to="/invitations" className={navLinkClass}>
                  Invitations
                </Link>

                <Link to="/notifications" className={navLinkClass}>
                  Notifications
                </Link>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="ml-1 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition duration-200 hover:border-red-200 hover:bg-red-50 hover:text-red-700 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className={navLinkClass}>
                  Login
                </Link>

                <Link
                  to="/register"
                  className="ml-1 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-indigo-200 transition duration-200 hover:-translate-y-0.5 hover:bg-brand-700 hover:shadow-md active:translate-y-0 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                >
                  Register
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl p-4 sm:p-6">
        <AnimatePresence mode="wait" initial={false}>
        <PageTransition key={location.pathname}>
        <Outlet />
        </PageTransition>
        </AnimatePresence>
      </main>
    </div>
  );
}

export default MainLayout;
