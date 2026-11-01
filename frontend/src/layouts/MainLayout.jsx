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
  LogOut,
  Mail,
  Menu,
  Users,
  X,
  BarChart3,
} from "lucide-react";

import { AnimatePresence } from "motion/react";

import PageTransition from "../components/PageTransition";
import { useAuth } from "../hooks/useAuth";

// Main sidebar navigation
const navigation = [
  {
    label: "Dashboard",
    path: "/dashboard",
    icon: Activity,
  },
  {
    label: "Teams",
    path: "/teams",
    icon: Users,
  },
  {
    label: "Invitations",
    path: "/invitations",
    icon: Mail,
  },
  {
    label: "Notifications",
    path: "/notifications",
    icon: Bell,
  },
  {
    label: "Analytics",
    path: "/analytics",
    icon: BarChart3,
  },
  {
    label: "Code Reviews",
    path: "/reviews",
    icon: Code2,
  },
];

function MainLayout() {
  const location = useLocation();
  const navigate = useNavigate();

  const { isAuthenticated, logout } = useAuth();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Logout the current user
  const handleLogout = () => {
    setMobileOpen(false);
    logout();
    navigate("/login");
  };

  // Determine whether a navigation item is active
  const isActive = (path) => {
    if (path === "/dashboard") {
      return location.pathname === "/dashboard";
    }

    if (path === "/teams") {
      return (
        location.pathname === "/teams" ||
        location.pathname.startsWith("/teams/")
      );
    }

    if (path === "/reviews") {
      return (
        location.pathname === "/reviews" ||
        location.pathname.startsWith("/reviews/")
      );
    }

    if (path === "/analytics") {
      return (
        location.pathname === "/analytics" ||
        location.pathname.startsWith("/analytics/")
      );
    }

    return location.pathname === path;
  };

  // Sidebar width for desktop
  const sidebarWidth = collapsed ? "md:w-[76px]" : "md:w-64";

  // Render navigation links
  const renderNavigation = (mobile = false) =>
    navigation.map(({ label, path, icon: Icon }) => {
      const active = isActive(path);

      const isCollapsed = collapsed && !mobile;

      return (
        <Link
          key={path}
          to={path}
          onClick={() => {
            if (mobile) {
              setMobileOpen(false);
            }
          }}
          title={isCollapsed ? label : undefined}
          aria-current={active ? "page" : undefined}
          className={`group flex items-center gap-3 rounded-xl border px-3 py-3 text-sm font-bold transition-all duration-200 ${
            active
              ? "border-[#B7E4DE] bg-[#E6F4F2] text-[#00534F] shadow-sm"
              : "border-transparent text-black hover:bg-[#E6F4F2] hover:text-[#00534F]"
          } ${isCollapsed ? "md:justify-center md:px-0" : ""}`}
        >
          <Icon
            size={19}
            strokeWidth={2.2}
            className={`shrink-0 ${
              active ? "text-[#007F79]" : "text-black"
            }`}
            aria-hidden="true"
          />

          <span
            className={`min-w-0 flex-1 whitespace-nowrap ${
              isCollapsed ? "md:hidden" : ""
            }`}
          >
            {label}
          </span>

          {active && !isCollapsed && (
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#007F79]"
              aria-hidden="true"
            />
          )}
        </Link>
      );
    });

  // Public layout for logged-out users
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-page text-text-primary">
        <header className="sticky top-0 z-40 border-b border-border-subtle bg-white/95 backdrop-blur-xl">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
            <Link
              to="/"
              className="flex items-center gap-3"
              aria-label="DevCollab home"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#007F79] text-white shadow-sm">
                <Code2 size={23} strokeWidth={2.5} aria-hidden="true" />
              </span>

              <span className="text-xl font-bold tracking-tight text-[#29231F]">
                Dev<span className="text-[#007F79]">Collab</span>
              </span>
            </Link>

            <nav className="flex items-center gap-2">
              <Link
                to="/login"
                className="rounded-lg px-4 py-2 text-sm font-semibold text-[#756B62] transition hover:bg-[#E6F4F2] hover:text-[#00534F]"
              >
                Login
              </Link>

              <Link
                to="/register"
                className="rounded-lg bg-[#007F79] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#005F5A]"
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

  // Authenticated dashboard layout
  return (
    <div className="min-h-screen bg-page text-text-primary">
      {/* Mobile sidebar backdrop */}
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm md:hidden"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-border-subtle bg-[var(--color-sidebar)] transition-[width,transform] duration-300 ease-in-out ${sidebarWidth} ${
          mobileOpen
            ? "translate-x-0 w-64"
            : "-translate-x-full md:translate-x-0"
        }`}
      >
        {/* Brand */}
        <div
          className={`flex h-[76px] shrink-0 items-center px-5 ${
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
            className="rounded-lg p-2 text-[#29231F] transition hover:bg-[#E6F4F2] md:hidden"
            aria-label="Close sidebar"
          >
            <X size={19} />
          </button>
        </div>

        {/* Workspace action */}
        <div className="px-4 pt-5">
          <Link
            to="/teams"
            onClick={() => setMobileOpen(false)}
            title={collapsed ? "Explore workspace" : undefined}
            className={`flex items-center justify-center gap-2 rounded-xl bg-[#007F79] px-3 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#005F5A] ${
              collapsed ? "md:px-0" : ""
            }`}
          >
            <Code2 size={18} aria-hidden="true" />

            <span className={collapsed ? "md:hidden" : ""}>
              Explore Workspace
            </span>
          </Link>
        </div>

        {/* Navigation */}
        <nav
          aria-label="Main navigation"
          className="flex-1 space-y-2 overflow-y-auto px-3 py-6"
        >
          <p
            className={`mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-black ${
              collapsed ? "md:hidden" : ""
            }`}
          >
            Workspace
          </p>

          {renderNavigation()}

        </nav>

        {/* Sidebar footer */}
        <div className="shrink-0 border-t border-border-subtle p-3">
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            className="hidden w-full items-center justify-center gap-3 rounded-xl px-3 py-3 text-sm font-bold text-black transition hover:bg-[#E6F4F2] md:flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <ChevronRight size={19} aria-hidden="true" />
            ) : (
              <>
                <ChevronLeft size={19} aria-hidden="true" />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold text-black transition hover:bg-rose-50 hover:text-rose-700 ${
              collapsed ? "md:justify-center md:px-0" : ""
            }`}
            title={collapsed ? "Logout" : undefined}
          >
            <LogOut size={19} aria-hidden="true" />

            <span className={collapsed ? "md:hidden" : ""}>
              Logout
            </span>
          </button>
        </div>
      </aside>

      {/* Main application area */}
      <div
        className={`min-h-screen transition-[margin] duration-300 ease-in-out ${
          collapsed ? "md:ml-[76px]" : "md:ml-64"
        }`}
      >
        {/* Top header */}
        <header className="sticky top-0 z-30 flex h-[76px] items-center justify-between gap-3 border-b border-[#E5D9CB] bg-white/95 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-border-subtle p-2 text-[#29231F] transition hover:bg-[#E6F4F2] md:hidden"
              aria-label="Open navigation menu"
            >
              <Menu size={21} />
            </button>

            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[#29231F]">
                {location.pathname.startsWith("/reviews")
                  ? "Code Reviews"
                  : location.pathname.startsWith("/teams")
                    ? "Team Workspace"
                    : navigation.find(
                        (item) => item.path === location.pathname
                      )?.label || "DevCollab"}
              </p>

              <p className="hidden text-xs text-[#756B62] sm:block">
                Your code collaboration workspace
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="flex shrink-0 items-center gap-2 rounded-xl border border-[#D6D3D1] px-3 py-2 text-sm font-bold text-[#29231F] transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
          >
            <LogOut size={16} aria-hidden="true" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </header>

        {/* Page content */}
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