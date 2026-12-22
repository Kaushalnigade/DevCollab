import { useEffect, useState } from "react";
import { fetchAuthOptions } from "../services/authApi";

export function useAuthCapability(active = true) {
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState(null);
    useEffect(() => {
        if (!active) return;
        const controller = new AbortController();
        fetchAuthOptions(controller.signal).then(
            (options) => {
                if (!controller.signal.aborted) setResult({ attempt, ...options });
            },
            () => {
                if (!controller.signal.aborted) setResult({ attempt, error: true });
            }
        );
        return () => controller.abort();
    }, [active, attempt]);

    const current = result?.attempt === attempt ? result : null;
    return {
        enabled: current?.enabled,
        accountManagement: current?.accountManagement,
        error: current?.error,
        retry: () => setAttempt((value) => value + 1),
    };
}
