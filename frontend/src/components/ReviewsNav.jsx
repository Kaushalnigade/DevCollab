import { NavLink } from "react-router-dom";

const tabs = [
    { to: "/reviews", label: "Code reviews", end: true },
    { to: "/reviews/upload", label: "Upload for review" },
    { to: "/reviews/history", label: "Review history" },
];

export default function ReviewsNav() {
    return (
        <nav
            aria-label="Code review pages"
            className="mb-5 flex gap-5 overflow-x-auto border-b border-border"
        >
            {tabs.map((tab) => (
                <NavLink
                    key={tab.to}
                    to={tab.to}
                    end={tab.end}
                    className={({ isActive }) =>
                        `shrink-0 border-b-2 px-1 pb-2 text-sm ${isActive ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`
                    }
                >
                    {tab.label}
                </NavLink>
            ))}
        </nav>
    );
}
