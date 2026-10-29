
import { useState } from "react";
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  Activity,
  Bell,
  ChevronLeft,
  ChevronRight,
  Code2,
  FolderKanban,
  Home,
  LogOut,
  Menu,
  Users,
  X,
  Mail,
} from "lucide-react";
import { AnimatePresence } from "motion/react";
import PageTransition from "../components/PageTransition";
import { useAuth } from "../hooks/useAuth";

const navigation = [
  { label: "Home", path: "/", icon: Home },
  { label: "Dashboard", path: "/dashboard", icon: Activity },
  { label: "Teams", path: "/teams", icon: Users },
  { label: "Invitations", path: "/invitations", icon: Mail },
  { label: "Notifications", path: "/notifications", icon: Bell },
];

function MainLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, logout } = useAuth();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    setMobileOpen(false);
    logout();
    navigate("/login");
  };

  const isActive = (path) => {
    if (path === "/") return location.pathname === "/";
    if (path === "/teams") {
      return (
        location.pathname === "/teams" ||
        location.pathname.startsWith("/teams/")
      );
    }
    if (path === "/dashboard") {
      return (
        location.pathname === "/dashboard" ||
        location.pathname.startsWith("/reviews/")
      );
    }
    return location.pathname === path;
  };

  const sidebarWidth = collapsed ? "md:w-[76px]" : "md:w-64";

  const renderNavigation = (mobile = false) =>
    navigation.map(({ label, path, icon: Icon }) => {
      const active = isActive(path);

      return (
        <Link
          key={path}
          to={path}
          onClick={() => {
            if (mobile) setMobileOpen(false);
          }}
          title={collapsed && !mobile ? label : undefined}
          className={`group flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-all duration-200 ${
            active
              ? "border border-indigo-400/20 bg-indigo-500/15 text-indigo-300 shadow-sm shadow-indigo-950/20"
              : "border border-transparent text-slate-400 hover:bg-white/[0.05] hover:text-slate-100"
          } ${collapsed && !mobile ? "md:justify-center md:px-0" : ""}`}
        >
          <Icon
            size={19}
            strokeWidth={1.8}
            className={
              active
                ? "shrink-0 text-indigo-300"
                : "shrink-0 text-slate-400 group-hover:text-cyan-300"
            }
            aria-hidden="true"
          />

          {(!collapsed || mobile) && <span>{label}</span>}

          {active && (!collapsed || mobile) && (
            <span className="ml-auto h-1.5 w-1.5 rounded-full bg-cyan-300" />
          )}
        </Link>
      );
    });

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-page text-text-primary">
        <header className="sticky top-0 z-40 border-b border-border-subtle bg-[var(--color-sidebar)]/95 backdrop-blur-xl">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
            <Link
              to="/"
              className="flex items-center gap-3"
              aria-label="DevCollab home"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#007F79] text-[var(--color-text-primary)] shadow-sm">
                <Code2 size={23} strokeWidth={2.5} aria-hidden="true" />
              </span>
              <span className="text-xl font-bold tracking-tight text-[var(--color-text-primary)]">
                Dev<span className="text-[#007F79]">Collab</span>
              </span>
            </Link>

            <nav className="flex items-center gap-2">
              <Link
                to="/login"
                  className="rounded-lg px-4 py-2 text-sm font-medium text-[var(--color-text-secondary)] transition hover:bg-[var(--color-page)] hover:text-[var(--color-text-primary)]"              >
                Login
              </Link>
              <Link
                to="/register"
                  className="rounded-lg bg-[#007F79] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#006963]"
              >
                Register
              </Link>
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

  return (
    <div className="min-h-screen bg-page text-text-primary">
      {/* Mobile sidebar backdrop */}
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden"
        />
      )}

      {/* Fixed sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-border-subtle bg-[var(--color-sidebar)] transition-all duration-300 ${sidebarWidth} ${
          mobileOpen
            ? "translate-x-0 w-64"
            : "-translate-x-full md:translate-x-0"
        }`}
      >
        {/* Brand */}
        <div
          className={`flex h-[76px] shrink-0 items-center border-b border-border-subtle px-5 ${
            collapsed ? "md:justify-center md:px-0" : "justify-between"
          }`}
        >
          <Link
            to="/dashboard"
            onClick={() => setMobileOpen(false)}
            className="flex min-w-0 items-center gap-3"
            aria-label="DevCollab dashboard"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#007F79] text-white shadow-sm">
              <Code2 size={23} strokeWidth={2.5} aria-hidden="true" />
            </span>

            <span
              className={`whitespace-nowrap text-lg font-bold tracking-tight text-[#29231F] ${
              collapsed ? "md:hidden" : ""
            }`}
            >
              Dev<span className="text-[#007F79]">Collab</span>
                </span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white md:hidden"
            aria-label="Close sidebar"
          >
            <X size={19} />
          </button>
        </div>

        {/* Create review action */}
        <div className="px-4 pt-5">
          <Link
            to="/teams"
            onClick={() => setMobileOpen(false)}
            title={collapsed ? "Open teams" : undefined}
            className={`flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-500 px-3 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-950/30 transition hover:from-indigo-500 hover:to-cyan-600 ${
              collapsed ? "md:px-0" : ""
            }`}
          >
            <Code2 size={18} />
            <span className={collapsed ? "md:hidden" : ""}>
              Explore workspace
            </span>
          </Link>
        </div>

        {/* Navigation */}
        <nav
          aria-label="Main navigation"
          className="flex-1 space-y-2 overflow-y-auto px-3 py-6"
        >
          <p
            className={`mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500 ${
              collapsed ? "md:hidden" : ""
            }`}
          >
            Workspace
          </p>

          {renderNavigation()}

          <div className="!my-5 border-t border-border-subtle" />

          <p
            className={`mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500 ${
              collapsed ? "md:hidden" : ""
            }`}
          >
            Your work
          </p>

          <Link
            to="/teams"
            onClick={() => setMobileOpen(false)}
            title={collapsed ? "Projects" : undefined}
            className={`group flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-slate-400 transition hover:bg-white/[0.05] hover:text-slate-100 ${
              collapsed ? "md:justify-center md:px-0" : ""
            }`}
          >
            <FolderKanban
              size={19}
              strokeWidth={1.8}
              className="shrink-0 group-hover:text-cyan-300"
            />
            <span className={collapsed ? "md:hidden" : ""}>
              Projects & teams
            </span>
          </Link>
        </nav>

        {/* Sidebar footer */}
        <div className="shrink-0 border-t border-border-subtle p-3">
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            className="hidden w-full items-center justify-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-400 transition hover:bg-white/5 hover:text-white md:flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <ChevronRight size={19} />
            ) : (
              <>
                <ChevronLeft size={19} />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-300 ${
              collapsed ? "md:justify-center md:px-0" : ""
            }`}
            title={collapsed ? "Logout" : undefined}
          >
            <LogOut size={19} />
            <span className={collapsed ? "md:hidden" : ""}>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main application area */}
      <div
        className={`min-h-screen transition-[margin] duration-300 ${
          collapsed ? "md:ml-[76px]" : "md:ml-64"
        }`}
      >
        {/* Top utility bar */}
        <header className="sticky top-0 z-30 flex h-[76px] items-center justify-between gap-3 border-b border-border-subtle bg-[#080D1A]/90 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-border-subtle p-2 text-slate-300 transition hover:bg-white/5 md:hidden"
              aria-label="Open navigation menu"
            >
              <Menu size={21} />
            </button>

            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-100">
                {location.pathname.startsWith("/reviews/")
                  ? "Code review"
                  : location.pathname.startsWith("/teams/")
                    ? "Team workspace"
                    : navigation.find((item) =>
                        item.path === "/"
                          ? location.pathname === "/"
                          : item.path === location.pathname
                      )?.label || "DevCollab"}
              </p>
              <p className="hidden text-xs text-slate-500 sm:block">
                Your code collaboration workspace
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="flex shrink-0 items-center gap-2 rounded-xl border border-border-subtle px-3 py-2 text-sm font-medium text-slate-300 transition hover:border-rose-400/30 hover:bg-rose-500/10 hover:text-rose-300"
          >
            <LogOut size={16} />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </header>

        <main className="mx-auto max-w-[1600px] p-4 sm:p-6 lg:p-8">
          <AnimatePresence mode="wait" initial={false}>
            <PageTransition key={location.pathname}>
              <Outlet />
            </PageTransition>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}

export default MainLayout;
