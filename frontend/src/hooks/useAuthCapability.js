import { useEffect, useState } from "react";
import { fetchAuthCapabilities } from "../services/authApi";

export function useAuthCapability(active = true) {
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState(null);
    useEffect(() => {
        if (!active) return;
        const controller = new AbortController();
        fetchAuthCapabilities(controller.signal).then(
            (enabled) => {
                if (!controller.signal.aborted) setResult({ attempt, enabled });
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
        error: current?.error,
        retry: () => setAttempt((value) => value + 1),
    };
}
