
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { AnimatePresence } from "motion/react";
import PageTransition from "../components/PageTransition";
import { useAuth } from "../hooks/useAuth";

function MainLayout() {
  const location = useLocation();
  const { isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const navLinkClass = (path) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition-all duration-200 ${
      location.pathname === path
        ? "bg-brand-600/20 text-brand-400"
        : "text-slate-300 hover:bg-white/5 hover:text-cyan-300"
    }`;

  return (
    <div className="min-h-screen bg-page text-text-primary">
      <header className="sticky top-0 z-40 border-b border-border-subtle bg-[#080D1A]/90 shadow-[0_4px_30px_rgba(0,0,0,0.2)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="group flex items-center gap-2 rounded-lg"
            aria-label="DevCollab home"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-400 text-lg font-bold text-white shadow-lg shadow-indigo-500/20 transition duration-200 group-hover:scale-105 group-hover:shadow-cyan-400/20">
              D
            </span>

            <span className="text-xl font-bold tracking-tight text-white">
              Dev<span className="text-brand-400">Collab</span>
            </span>
          </Link>

          <nav
            aria-label="Main navigation"
            className="flex flex-wrap items-center gap-1"
          >
            <Link to="/" className={navLinkClass("/")}>
              Home
            </Link>

            {isAuthenticated ? (
              <>
                <Link
                  to="/dashboard"
                  className={navLinkClass("/dashboard")}
                >
                  Dashboard
                </Link>

                <Link
                  to="/teams"
                  className={navLinkClass("/teams")}
                >
                  Teams
                </Link>

                <Link
                  to="/invitations"
                  className={navLinkClass("/invitations")}
                >
                  Invitations
                </Link>

                <Link
                  to="/notifications"
                  className={navLinkClass("/notifications")}
                >
                  Notifications
                </Link>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="ml-1 rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 transition duration-200 hover:border-rose-400/50 hover:bg-rose-500/10 hover:text-rose-300 active:scale-[0.97]"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className={navLinkClass("/login")}>
                  Login
                </Link>

                <Link
                  to="/register"
                  className="ml-1 rounded-lg bg-gradient-to-r from-indigo-600 to-indigo-500 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-indigo-950/40 transition duration-200 hover:-translate-y-0.5 hover:from-indigo-500 hover:to-cyan-500 hover:shadow-indigo-500/20 active:translate-y-0 active:scale-[0.98]"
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
