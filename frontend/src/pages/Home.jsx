import { Link } from "react-router-dom";
import { Code2, Users, GitPullRequest } from "lucide-react";

function Home() {
  const features = [
    {
      icon: Code2,
      title: "AI Code Review",
      description:
        "Analyze code and identify potential bugs and improvements.",
    },
    {
      icon: Users,
      title: "Team Collaboration",
      description:
        "Organize teams and collaborate on code review tasks.",
    },
    {
      icon: GitPullRequest,
      title: "Review Tracking",
      description:
        "Track review statuses and keep your work organized.",
    },
  ];

  return (
    <main className="relative isolate min-h-[calc(100vh-64px)] overflow-hidden bg-[var(--color-page)] px-6 py-16 text-[var(--color-text-primary)] sm:py-20">
      {/* Background decoration */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute left-1/2 top-0 h-72 w-72 -translate-x-1/2 rounded-full bg-[var(--color-brand-200)] opacity-30 blur-[100px]" />

        <div className="absolute left-1/4 top-40 h-48 w-48 rounded-full bg-[var(--color-brand-100)] opacity-40 blur-[80px]" />
      </div>

      <div className="mx-auto max-w-5xl">
        {/* Hero section */}
        <section className="text-center">
          <p className="mb-4 text-sm font-semibold uppercase tracking-[0.2em] text-[var(--color-brand-700)]">
            AI-Powered Development
          </p>

          <h1 className="text-4xl font-bold tracking-tight text-[var(--color-text-primary)] sm:text-6xl">
            Welcome to{" "}
            <span className="text-[var(--color-brand-600)]">
              DevCollab
            </span>
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-base leading-8 text-[var(--color-text-secondary)] sm:text-lg">
            Review code, collaborate with your team, and identify potential
            issues with AI-powered code analysis — all in one place.
          </p>

          {/* Primary actions */}
          <div className="mt-10 flex flex-wrap justify-center gap-4">
            <Link
              to="/login"
              className="inline-flex items-center justify-center rounded-lg bg-[var(--color-brand-600)] px-7 py-3 font-semibold text-white shadow-sm transition-colors hover:bg-[var(--color-brand-700)]"
            >
              Login
            </Link>

            <Link
              to="/register"
              className="inline-flex items-center justify-center rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-7 py-3 font-semibold text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-sidebar)]"
            >
              Register
            </Link>
          </div>
        </section>

        {/* Feature cards */}
        <section
          aria-label="DevCollab features"
          className="mt-16 grid gap-6 sm:mt-20 sm:grid-cols-2 lg:grid-cols-3"
        >
          {features.map((feature) => {
            const Icon = feature.icon;

            return (
              <article
                key={feature.title}
                className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-6 shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-md"
              >
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-[var(--color-brand-50)] text-[var(--color-brand-700)]">
                  <Icon size={22} aria-hidden="true" />
                </div>

                <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
                  {feature.title}
                </h2>

                <p className="mt-2 text-sm leading-6 text-[var(--color-text-secondary)]">
                  {feature.description}
                </p>
              </article>
            );
          })}
        </section>
      </div>
    </main>
  );
}

export default Home;
