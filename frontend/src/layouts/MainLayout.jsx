import { Suspense, useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
    ArrowRight,
    ArrowUpRight,
    BarChart3,
    Bell,
    Code2,
    FolderKanban,
    GitPullRequest,
    LogOut,
    LayoutDashboard,
    Mail,
    Menu,
    PanelLeftClose,
    PanelLeftOpen,
    Plus,
    Search,
    Users,
    X,
} from "lucide-react";
import { AnimatePresence } from "motion/react";
import PageTransition from "../components/PageTransition";
import { useAuth } from "../hooks/useAuth";
import api from "../services/api";
import { connectAuthenticatedSocket } from "../services/authSocket";

function RouteContent() {
    return (
        <Suspense
            fallback={
                <p role="status" className="p-4 text-sm text-muted-foreground">
                    Loading page…
                </p>
            }
        >
            <Outlet />
        </Suspense>
    );
}

const navigation = [
    { label: "Dashboard", path: "/dashboard", icon: LayoutDashboard },
    { label: "Teams", path: "/teams", icon: Users },
    { label: "Projects", path: "/projects", icon: FolderKanban },
    { label: "Code Reviews", path: "/reviews", icon: GitPullRequest },
    { label: "Invitations", path: "/invitations", icon: Mail },
    { label: "Notifications", path: "/notifications", icon: Bell },
    { label: "Analytics", path: "/analytics", icon: BarChart3 },
];
const directions = ["graphite", "paper", "signal"];

function ThemeSwitcher({ direction, onChange, className }) {
    return (
        <div
            role="group"
            aria-label="Visual direction"
            className={"items-center rounded-md border border-border bg-surface p-0.5 " + className}
        >
            {directions.map((item) => (
                <button
                    key={item}
                    type="button"
                    aria-pressed={direction === item}
                    onClick={() => onChange(item)}
                    className={
                        "flex-1 rounded px-2 py-1 text-xs font-medium capitalize " +
                        (direction === item
                            ? "bg-card text-foreground shadow-sm"
                            : "text-muted-foreground hover:bg-accent hover:text-foreground")
                    }
                >
                    {item}
                </button>
            ))}
        </div>
    );
}

function MainLayout() {
    const location = useLocation();
    const navigate = useNavigate();
    const { isAuthenticated, logout, token } = useAuth();
    const [collapsed, setCollapsed] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [direction, setDirection] = useState(() => {
        const preferred = localStorage.getItem("dc-direction");
        return directions.includes(preferred) ? preferred : "graphite";
    });
    const [profileState, setProfileState] = useState({ token: null, user: null });
    const user = profileState.token === token ? profileState.user : null;
    const [unreadState, setUnreadState] = useState({ token: null, count: 0 });
    const unreadCount = unreadState.token === token ? unreadState.count : 0;
    const [query, setQuery] = useState("");
    const [searchOpen, setSearchOpen] = useState(false);
    const [searchState, setSearchState] = useState({
        key: "",
        results: [],
        loading: false,
        error: "",
    });
    const searchInputRef = useRef(null);
    const searchKey =
        isAuthenticated && token && query.trim().length >= 2 ? `${token}:${query.trim()}` : "";
    const activeSearch = searchState.key === searchKey ? searchState : null;
    const searchResults = activeSearch?.results || [];
    const searchLoading = activeSearch?.loading || false;
    const searchError = activeSearch?.error || "";

    useEffect(() => {
        document.documentElement.dataset.direction = direction;
        localStorage.setItem("dc-direction", direction);
    }, [direction]);

    useEffect(() => {
        if (!isAuthenticated || !token) return undefined;
        let cancelled = false;
        const onProfileUpdated = (event) => setProfileState({ token, user: event.detail });
        window.addEventListener("devcollab:profile-updated", onProfileUpdated);
        api.get("/auth/me")
            .then(({ data }) => {
                if (!cancelled) setProfileState({ token, user: data });
            })
            .catch(() => {
                if (!cancelled) setProfileState({ token, user: null });
            });
        return () => {
            cancelled = true;
            window.removeEventListener("devcollab:profile-updated", onProfileUpdated);
        };
    }, [isAuthenticated, token]);

    const initials = (user?.name || user?.email || "DC")
        .split(/[\s@]+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase();

    useEffect(() => {
        const onKeyDown = (event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
                event.preventDefault();
                searchInputRef.current?.focus();
                setSearchOpen(true);
            }
            if (event.key === "Escape") setSearchOpen(false);
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, []);

    useEffect(() => {
        const term = query.trim();
        if (!searchKey) return undefined;
        let cancelled = false;
        const timer = setTimeout(async () => {
            setSearchState({ key: searchKey, results: [], loading: true, error: "" });
            try {
                const response = await api.get("/search", { params: { q: term } });
                if (!cancelled)
                    setSearchState({
                        key: searchKey,
                        results: response.data || [],
                        loading: false,
                        error: "",
                    });
            } catch (err) {
                if (!cancelled)
                    setSearchState({
                        key: searchKey,
                        results: [],
                        loading: false,
                        error:
                            err.response?.data?.message ||
                            "Search could not load workspace results.",
                    });
            }
        }, 250);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [query, isAuthenticated, searchKey, token]);

    useEffect(() => {
        if (!isAuthenticated || !token) return undefined;
        let cancelled = false;
        api.get("/notifications", { params: { limit: 1 } })
            .then(({ data }) => {
                if (!cancelled) setUnreadState({ token, count: data.unreadCount || 0 });
            })
            .catch(() => {});
        const { socket, close } = connectAuthenticatedSocket(token);
        const onNotification = () =>
            setUnreadState((current) => ({
                token,
                count: (current.token === token ? current.count : 0) + 1,
            }));
        const onNotificationStateChanged = ({ unreadCount: nextUnreadCount } = {}) => {
            if (Number.isFinite(nextUnreadCount)) setUnreadState({ token, count: nextUnreadCount });
        };
        const refreshCount = () =>
            api
                .get("/notifications", { params: { limit: 1 } })
                .then(({ data }) => {
                    if (!cancelled) setUnreadState({ token, count: data.unreadCount || 0 });
                })
                .catch(() => {});
        socket.on("newNotification", onNotification);
        socket.on("notificationStateChanged", onNotificationStateChanged);
        window.addEventListener("devcollab:notifications-changed", refreshCount);
        return () => {
            cancelled = true;
            socket.off("newNotification", onNotification);
            socket.off("notificationStateChanged", onNotificationStateChanged);
            window.removeEventListener("devcollab:notifications-changed", refreshCount);
            close();
        };
    }, [isAuthenticated, token]);
    const handleLogout = () => {
        setMobileOpen(false);
        logout();
        navigate("/login");
    };

    if (!isAuthenticated) {
        return (
            <div
                className={
                    (location.pathname === "/" ? "public-theme " : "auth-shell ") +
                    "min-h-screen bg-background text-foreground"
                }
            >
                <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-xl">
                    <nav
                        className="mx-auto flex h-20 max-w-[1380px] items-center justify-between gap-5 px-5 sm:px-8"
                        aria-label="Main navigation"
                    >
                        <Link
                            to="/"
                            className="flex shrink-0 items-center gap-3 text-xl font-semibold tracking-tight"
                        >
                            <span className="flex size-11 items-center justify-center rounded-md bg-primary text-primary-foreground">
                                <Code2 className="size-6" />
                            </span>
                            DevCollab<span className="-ml-2 text-primary">.</span>
                        </Link>
                        {location.pathname === "/" && (
                            <div className="hidden items-center gap-9 text-base text-muted-foreground md:flex">
                                <a href="#features" className="transition hover:text-foreground">
                                    Features
                                </a>
                                <a
                                    href="#how-it-works"
                                    className="transition hover:text-foreground"
                                >
                                    How it works
                                </a>
                                <a
                                    href="#workspace"
                                    className="inline-flex items-center gap-1.5 transition hover:text-foreground"
                                >
                                    Workspace <ArrowUpRight className="size-4" />
                                </a>
                            </div>
                        )}
                        <div className="ml-auto flex shrink-0 items-center gap-3 sm:gap-6">
                            <Link
                                to="/login"
                                className="rounded-md px-2 py-2 text-base font-medium text-foreground hover:text-primary"
                            >
                                Sign in
                            </Link>
                            <Link
                                to="/register"
                                className="inline-flex h-11 items-center gap-2 rounded-md action-primary px-4 text-sm font-semibold shadow-sm transition sm:px-5 sm:text-base"
                            >
                                Get started <ArrowRight className="size-4" />
                            </Link>
                        </div>
                    </nav>
                </header>
                <main>
                    <AnimatePresence mode="wait" initial={false}>
                        <PageTransition key={location.pathname}>
                            <RouteContent />
                        </PageTransition>
                    </AnimatePresence>
                </main>
            </div>
        );
    }

    const active = (path) =>
        location.pathname === path ||
        (path !== "/dashboard" && location.pathname.startsWith(`${path}/`));
    const navItems = (isMobile = false) =>
        navigation.map(({ label, path, icon: Icon }) => (
            <Link
                key={path}
                to={path}
                onClick={() => isMobile && setMobileOpen(false)}
                title={collapsed && !isMobile ? label : undefined}
                aria-current={active(path) ? "page" : undefined}
                className={`group flex h-11 items-center gap-3 rounded-md px-2.5 text-sm font-medium transition-colors ${active(path) ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"} ${collapsed && !isMobile ? "justify-center px-0" : ""}`}
            >
                <Icon className={`size-4 shrink-0 ${active(path) ? "text-sidebar-primary" : ""}`} />
                {(!collapsed || isMobile) && <span className="truncate">{label}</span>}
            </Link>
        ));

    return (
        <div className="min-h-screen w-full bg-background text-foreground">
            <aside
                className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-sidebar-border bg-sidebar [--ring:var(--sidebar-ring)] transition-[width] duration-200 md:flex ${collapsed ? "w-16" : "w-64"}`}
            >
                <div
                    className={`flex h-16 items-center gap-3 px-4 ${collapsed ? "justify-center px-0" : ""}`}
                >
                    <Link
                        to="/dashboard"
                        className="flex items-center gap-2"
                        aria-label="DevCollab dashboard"
                    >
                        <span className="flex size-9 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
                            <Code2 className="size-5" />
                        </span>
                        {!collapsed && <span className="text-lg font-semibold">DevCollab</span>}
                    </Link>
                </div>
                <div className="px-2 pb-3">
                    <Link
                        to="/reviews/upload"
                        title={collapsed ? "New review" : undefined}
                        className="flex h-11 items-center justify-center gap-2 rounded-md bg-sidebar-primary text-sm font-medium text-sidebar-primary-foreground hover:brightness-90 active:brightness-80"
                    >
                        <Plus className="size-4" />
                        {!collapsed && "New review"}
                    </Link>
                </div>
                <nav className="flex flex-col gap-0.5 px-2" aria-label="Workspace navigation">
                    {navItems()}
                </nav>
                <div className="mt-auto space-y-1 border-t border-sidebar-border p-2">
                    <button
                        onClick={handleLogout}
                        title={collapsed ? "Log out" : undefined}
                        className={`flex h-11 w-full items-center gap-3 rounded-md px-2.5 text-sm text-sidebar-foreground hover:bg-sidebar-accent/60 ${collapsed ? "justify-center px-0" : ""}`}
                    >
                        <LogOut className="size-4 shrink-0" />
                        {!collapsed && <span>Log out</span>}
                    </button>
                    <button
                        onClick={() => setCollapsed((value) => !value)}
                        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                        className={`flex h-11 w-full items-center gap-2 rounded-md px-2.5 text-sm text-sidebar-foreground hover:bg-sidebar-accent/60 ${collapsed ? "justify-center px-0" : ""}`}
                    >
                        {collapsed ? (
                            <PanelLeftOpen className="size-4" />
                        ) : (
                            <>
                                <PanelLeftClose className="size-4" />
                                Collapse
                            </>
                        )}
                    </button>
                </div>
            </aside>
            {mobileOpen && (
                <div className="fixed inset-0 z-40 md:hidden">
                    <button
                        className="absolute inset-0 bg-foreground/30"
                        onClick={() => setMobileOpen(false)}
                        aria-label="Close menu"
                    />
                    <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-sidebar text-sidebar-foreground [--ring:var(--sidebar-ring)]">
                        <div className="flex h-14 items-center justify-between px-4">
                            <span className="font-semibold">DevCollab</span>
                            <button onClick={() => setMobileOpen(false)} aria-label="Close menu">
                                <X className="size-4" />
                            </button>
                        </div>
                        <nav
                            className="flex flex-col gap-0.5 px-2"
                            aria-label="Workspace navigation"
                        >
                            {navItems(true)}
                        </nav>
                        <ThemeSwitcher
                            direction={direction}
                            onChange={setDirection}
                            className="mx-2 mt-3 flex"
                        />
                        <div className="mt-auto border-t border-sidebar-border p-2">
                            <button
                                onClick={handleLogout}
                                className="flex h-11 w-full items-center gap-3 rounded-md px-2.5 text-sm text-sidebar-foreground hover:bg-sidebar-accent/60"
                            >
                                <LogOut className="size-4" />
                                Log out
                            </button>
                        </div>
                    </aside>
                </div>
            )}
            <div
                className={`flex min-h-screen flex-col transition-[padding] duration-200 ${collapsed ? "md:pl-16" : "md:pl-64"}`}
            >
                <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-background/90 px-4 backdrop-blur md:px-6">
                    <button
                        onClick={() => setMobileOpen(true)}
                        aria-label="Open menu"
                        className="rounded-md p-1.5 hover:bg-accent md:hidden"
                    >
                        <Menu className="size-5" />
                    </button>
                    <div className="relative flex-1 max-w-md">
                        <form
                            onSubmit={(event) => {
                                event.preventDefault();
                                setSearchOpen(true);
                                searchInputRef.current?.focus();
                            }}
                            className="flex h-11 items-center gap-2 rounded-md border border-input bg-card px-3 text-sm text-muted-foreground focus-within:ring-2 focus-within:ring-ring"
                        >
                            <Search className="size-4 shrink-0" />
                            <input
                                ref={searchInputRef}
                                aria-label="Search reviews, files, teams, and people"
                                value={query}
                                onFocus={() => setSearchOpen(true)}
                                onChange={(event) => setQuery(event.target.value)}
                                placeholder="Search reviews, files, people…"
                                className="w-full bg-transparent text-foreground outline-none placeholder:text-muted-foreground"
                            />
                            <button
                                type="submit"
                                aria-label="Search"
                                title="Search"
                                className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                            >
                                <Search className="size-4" />
                            </button>
                        </form>
                        {searchOpen && query.trim().length >= 2 && (
                            <div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[min(70vh,28rem)] overflow-y-auto rounded-md border border-border bg-popover text-popover-foreground shadow-lg">
                                {searchLoading ? (
                                    <p className="p-4 text-sm text-muted-foreground">
                                        Searching your workspace…
                                    </p>
                                ) : searchError ? (
                                    <p role="alert" className="p-4 text-sm text-danger">
                                        {searchError}
                                    </p>
                                ) : searchResults.length ? (
                                    <ul className="py-1">
                                        {searchResults.map((result, index) => (
                                            <li key={`${result.kind}-${result.path}-${index}`}>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        navigate(result.path);
                                                        setSearchOpen(false);
                                                        setQuery("");
                                                    }}
                                                    className="w-full px-4 py-2.5 text-left hover:bg-accent"
                                                >
                                                    <span className="flex items-center justify-between gap-3">
                                                        <span className="truncate text-sm font-medium">
                                                            {result.title}
                                                        </span>
                                                        <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground">
                                                            {result.kind}
                                                        </span>
                                                    </span>
                                                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                                        {result.subtitle}
                                                    </span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="p-4 text-sm text-muted-foreground">
                                        No matching reviews, files, teams, or people.
                                    </p>
                                )}
                            </div>
                        )}
                    </div>
                    <div className="ml-auto flex items-center gap-2">
                        <ThemeSwitcher
                            direction={direction}
                            onChange={setDirection}
                            className="hidden sm:flex"
                        />
                        <Link
                            to="/notifications"
                            aria-label={
                                unreadCount
                                    ? `Notifications, ${unreadCount} unread`
                                    : "Notifications"
                            }
                            className="relative rounded-md p-2 hover:bg-accent"
                        >
                            <Bell className="size-4" />
                            {unreadCount > 0 && (
                                <span className="absolute -right-0.5 -top-0.5 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold text-destructive-foreground">
                                    {unreadCount > 99 ? "99+" : unreadCount}
                                </span>
                            )}
                        </Link>
                        <Link
                            to="/profile"
                            aria-label={user?.name ? `Profile: ${user.name}` : "Profile"}
                            title={user?.name || "Profile"}
                            className="flex size-10 items-center justify-center rounded-full border border-border bg-secondary text-sm font-semibold text-secondary-foreground hover:ring-2 hover:ring-ring"
                        >
                            {initials}
                        </Link>
                    </div>
                </header>
                <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 md:px-6 lg:px-8">
                    <AnimatePresence mode="wait" initial={false}>
                        <PageTransition key={location.pathname}>
                            <RouteContent />
                        </PageTransition>
                    </AnimatePresence>
                </main>
            </div>
        </div>
    );
}

export default MainLayout;
