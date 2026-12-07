import { BarChart3 } from "lucide-react";

export default function Analytics() {
    return (
        <div className="mx-auto flex min-h-[60vh] max-w-3xl flex-col items-center justify-center text-center">
            <span className="flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary">
                <BarChart3 className="size-7" aria-hidden="true" />
            </span>
            <h1 className="mt-5 text-2xl font-semibold">Analytics</h1>
            <p className="mt-2 max-w-md text-base text-muted-foreground">
                Analytics graphs and insights will be added here later.
            </p>
        </div>
    );
}
