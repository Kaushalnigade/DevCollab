import { Link } from "react-router-dom";
import {
    ArrowRight,
    Bell,
    Check,
    CheckCircle2,
    Code2,
    FileCode2,
    FolderGit2,
    GitBranch,
    GitPullRequest,
    History,
    Sparkles,
    Users,
} from "lucide-react";
import hardware from "../assets/developer-hardware.jpg";

const features = [
    {
        icon: Sparkles,
        title: "AI Code Review",
        description:
            "Catch bugs, security risks, and missed opportunities with context-aware Gemini feedback.",
        tagline: "A second pair of eyes, always.",
    },
    {
        icon: Users,
        title: "Real-Time Collaboration",
        description:
            "Keep conversations close to the code. Work through changes with your team, live.",
        tagline: "Less waiting. More building.",
    },
    {
        icon: FolderGit2,
        title: "Project Management",
        description:
            "Bring your repositories, teams, and reviews into one thoughtfully organized workspace.",
        tagline: "Every project, in focus.",
    },
    {
        icon: GitPullRequest,
        title: "Peer Code Review",
        description:
            "Share knowledge through meaningful feedback, inline discussions, and clear approvals.",
        tagline: "Better code is a team effort.",
    },
    {
        icon: Bell,
        title: "Smart Notifications",
        description:
            "Stay in the loop on the reviews, comments, and updates that matter to your work.",
        tagline: "The signal. Not the noise.",
    },
    {
        icon: History,
        title: "Review History",
        description: "Trace decisions, revisit feedback, and see how your code improves over time.",
        tagline: "Nothing valuable gets lost.",
    },
];

const steps = [
    {
        number: "01",
        title: "Create a workspace",
        description: "Set up a team and choose the project for your code review.",
    },
    {
        number: "02",
        title: "Upload your source",
        description: "Add one or more supported source files to a review.",
    },
    {
        number: "03",
        title: "Review together",
        description: "Read AI findings, discuss the code, and keep track of the review.",
    },
];

function Home() {
    return (
        <div className="public-theme overflow-hidden bg-background text-foreground">
            <section className="relative isolate overflow-hidden bg-ink px-5 pb-10 pt-12 text-ink-foreground sm:px-8 sm:pt-16 lg:pt-16">
                <img
                    src={hardware}
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 -z-20 size-full object-cover object-center opacity-[0.65]"
                />
                <div
                    aria-hidden="true"
                    className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(7,19,18,0.62)_0%,rgba(7,19,18,0.56)_48%,rgba(7,19,18,0.76)_100%)]"
                />
                <div
                    aria-hidden="true"
                    className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_50%_35%,rgba(0,143,134,0.17),transparent_58%)]"
                />

                <div className="mx-auto flex max-w-6xl flex-col items-center text-center">
                    <span className="inline-flex items-center gap-2 rounded-full border border-ink-border bg-ink/50 px-3 py-1.5 text-xs text-ink-muted backdrop-blur-sm">
                        <Sparkles className="size-4 text-brand-accent" /> Built for developers.
                        Powered by AI.
                    </span>
                    <p className="mt-6 text-base font-semibold tracking-wide text-brand-accent">
                        DevCollab
                    </p>
                    <h1 className="mt-4 max-w-6xl text-[clamp(2.45rem,4.8vw,4.75rem)] font-semibold leading-[1.02] tracking-tight">
                        Build Together. Review Smarter.
                        <br />
                        <span className="text-brand-accent">Ship Better.</span>
                    </h1>
                    <p className="mt-5 max-w-3xl text-sm leading-6 text-ink-muted sm:text-base sm:leading-7">
                        Your collaborative workspace for smarter code reviews.
                        <br className="hidden sm:block" /> Bring your team and AI together to turn
                        good code into great code.
                    </p>
                    <div className="mt-6 flex w-full flex-col justify-center gap-2.5 sm:w-auto sm:flex-row">
                        <Link
                            to="/register"
                            className="inline-flex h-[52px] items-center justify-center gap-2 rounded-md bg-primary px-7 text-sm font-semibold text-primary-foreground shadow-lg shadow-black/20 transition hover:-translate-y-0.5 hover:brightness-105"
                        >
                            Get Started <ArrowRight className="size-5" />
                        </Link>
                        <Link
                            to="/login"
                            className="inline-flex h-[52px] items-center justify-center gap-2 rounded-md border border-ink-border bg-ink/35 px-7 text-sm font-medium text-ink-foreground transition hover:bg-ink/70"
                        >
                            Explore workspace <ArrowRight className="size-4 -rotate-45" />
                        </Link>
                    </div>
                    <div className="mt-4 flex flex-wrap justify-center gap-x-6 gap-y-2 text-[12px] text-ink-muted">
                        <span className="inline-flex items-center gap-2">
                            <Check className="size-4 text-brand-accent" /> AI + human feedback
                        </span>
                        <span className="inline-flex items-center gap-2">
                            <Check className="size-4 text-brand-accent" /> Built for your workflow
                        </span>
                    </div>

                    <div className="review-preview mt-10 w-full max-w-[850px] overflow-hidden rounded-xl border border-border bg-card text-card-foreground text-left sm:mt-14">
                        <div className="flex min-h-12 items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
                            <div className="flex min-w-0 items-center gap-3">
                                <GitPullRequest className="size-5 shrink-0 text-primary" />
                                <span className="truncate text-sm font-medium sm:text-base">
                                    Secure user profile endpoint
                                </span>
                            </div>
                            <span className="hidden shrink-0 items-center gap-2 font-mono text-xs text-muted-foreground sm:inline-flex">
                                <GitBranch className="size-4" /> feat/user-profile
                            </span>
                        </div>
                        <div className="grid md:grid-cols-[1.2fr_0.8fr]">
                            <div className="border-b border-border md:border-b-0 md:border-r">
                                <div className="flex items-center justify-between border-b border-border px-4 py-3 font-mono text-xs text-muted-foreground sm:px-6">
                                    <span className="inline-flex items-center gap-2">
                                        <FileCode2 className="size-4" /> src/api/users.ts
                                    </span>
                                    <span>
                                        <span className="text-success">+3</span>
                                        <span className="ml-3 text-danger">−1</span>
                                    </span>
                                </div>
                                <div className="overflow-hidden p-4 font-mono text-xs leading-7 sm:p-6 sm:text-sm">
                                    <div className="flex gap-5 whitespace-nowrap text-muted-foreground">
                                        <span>12</span>
                                        <span>export async function getUser(id) &#123;</span>
                                    </div>
                                    <div className="-mx-4 flex gap-5 bg-danger-soft px-4 text-danger sm:-mx-6 sm:px-6">
                                        <span>13</span>
                                        <span> const user = await User.findById(id);</span>
                                    </div>
                                    <div className="-mx-4 flex gap-5 bg-success-soft px-4 text-success sm:-mx-6 sm:px-6">
                                        <span>13</span>
                                        <span>+ if (!user) throw new NotFoundError();</span>
                                    </div>
                                    <div className="flex gap-5 whitespace-nowrap text-muted-foreground">
                                        <span>14</span>
                                        <span> return user;</span>
                                    </div>
                                    <div className="flex gap-5 whitespace-nowrap text-muted-foreground">
                                        <span>15</span>
                                        <span>&#125;</span>
                                    </div>
                                </div>
                            </div>
                            <div className="p-4 sm:p-6">
                                <div className="flex items-center justify-between gap-3">
                                    <h2 className="inline-flex items-center gap-2 text-base font-semibold">
                                        <Sparkles className="size-5 text-primary" /> AI review
                                    </h2>
                                    <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-medium text-primary">
                                        Gemini
                                    </span>
                                </div>
                                <div className="mt-5 rounded-md border border-border p-4">
                                    <p className="flex items-center gap-2 text-sm font-semibold">
                                        <span className="size-2 rounded-full bg-amber-500" />{" "}
                                        Sensitive data exposure
                                    </p>
                                    <p className="mt-2 text-sm leading-6 text-muted-foreground">
                                        Consider excluding private fields before returning the user
                                        profile.
                                    </p>
                                    <p className="mt-3 font-mono text-xs text-muted-foreground">
                                        src/api/users.ts · line 13
                                    </p>
                                </div>
                                <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                                    <span>Finding 1 of 3</span>
                                    <span className="inline-flex items-center gap-1 font-medium text-primary">
                                        View review <ArrowRight className="size-3.5" />
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <section id="features" className="scroll-mt-24 px-5 py-12 sm:px-8 sm:py-16">
                <div className="mx-auto max-w-[1380px]">
                    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-end">
                        <div>
                            <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                                One workspace. Better code.
                            </p>
                            <h2 className="mt-4 max-w-3xl text-[clamp(1.8rem,2.7vw,2.375rem)] font-semibold leading-[1.12] tracking-tight">
                                Everything your team needs.
                                <br />
                                Nothing in the way.
                            </h2>
                        </div>
                        <p className="max-w-md text-sm leading-6 text-muted-foreground lg:justify-self-end">
                            From the first commit to the final approval, keep your team moving in
                            the same direction.
                        </p>
                    </div>
                    <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                        {features.map(({ icon: Icon, title, description, tagline }) => (
                            <article
                                key={title}
                                className="flex min-h-[270px] flex-col rounded-lg border border-border bg-card p-5 transition hover:-translate-y-1 hover:border-primary/40 hover:shadow-md sm:p-6"
                            >
                                <span className="flex size-11 items-center justify-center rounded-md border border-primary/20 bg-primary-soft text-primary">
                                    <Icon className="size-[22px]" />
                                </span>
                                <h3 className="mt-4 text-[18px] font-semibold">{title}</h3>
                                <p className="mt-2 flex-1 text-[15px] leading-[1.45] text-muted-foreground">
                                    {description}
                                </p>
                                <p className="mt-4 border-t border-border pt-3 font-mono text-xs tracking-wide text-primary">
                                    {tagline}
                                </p>
                            </article>
                        ))}
                    </div>
                </div>
            </section>

            <section
                id="how-it-works"
                className="scroll-mt-24 border-y border-border bg-surface px-5 py-12 sm:px-8 sm:py-16"
            >
                <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
                    <div>
                        <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                            How it works
                        </p>
                        <h2 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
                            From source files to shared feedback.
                        </h2>
                        <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">
                            A simple workflow keeps your code, review results, and teammates
                            connected.
                        </p>
                    </div>
                    <div className="divide-y divide-border rounded-lg border border-border bg-card px-5 sm:px-7">
                        {steps.map(({ number, title, description }) => (
                            <article key={number} className="flex gap-5 py-5 sm:py-6">
                                <span className="pt-0.5 font-mono text-sm text-primary">
                                    {number}
                                </span>
                                <div>
                                    <h3 className="font-semibold">{title}</h3>
                                    <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                                        {description}
                                    </p>
                                </div>
                            </article>
                        ))}
                    </div>
                </div>
            </section>

            <section id="workspace" className="scroll-mt-24 px-5 py-16 sm:px-8 sm:py-20">
                <div className="mx-auto flex max-w-6xl flex-col gap-6 rounded-xl bg-ink px-5 py-7 text-ink-foreground sm:px-8 sm:py-9 lg:flex-row lg:items-center lg:justify-between">
                    <div className="max-w-2xl">
                        <p className="inline-flex items-center gap-2 text-sm text-brand-accent">
                            <CheckCircle2 className="size-4" /> Built for your workflow
                        </p>
                        <h2 className="mt-4 text-2xl font-semibold leading-tight sm:text-3xl">
                            Ready to review smarter?
                        </h2>
                        <p className="mt-2 text-sm leading-6 text-ink-muted">
                            Bring your team into one workspace and start with your next code review.
                        </p>
                    </div>
                    <Link
                        to="/register"
                        className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:brightness-105"
                    >
                        Get started <ArrowRight className="size-4" />
                    </Link>
                </div>
            </section>

            <footer className="border-t border-border px-5 py-6 sm:px-8">
                <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                    <Link to="/" className="flex items-center gap-2 font-semibold">
                        <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
                            <Code2 className="size-4" />
                        </span>
                        DevCollab<span className="text-primary">.</span>
                    </Link>
                    <p className="text-sm text-muted-foreground">
                        Build together. Review smarter. Ship better.
                    </p>
                    <div className="flex gap-4 text-sm">
                        <Link to="/login" className="text-muted-foreground hover:text-foreground">
                            Sign in
                        </Link>
                        <Link to="/register" className="font-medium text-primary hover:underline">
                            Get started
                        </Link>
                    </div>
                </div>
            </footer>
        </div>
    );
}

export default Home;
