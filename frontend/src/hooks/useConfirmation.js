import { useEffect, useRef, useState } from "react";

export function useConfirmation() {
    const [confirmation, setConfirmation] = useState(null);
    const pending = useRef(null);

    useEffect(
        () => () => {
            pending.current?.(false);
            pending.current = null;
        },
        []
    );

    const confirm = (message, confirmLabel) => {
        if (pending.current) return Promise.resolve(false);
        return new Promise((resolve) => {
            pending.current = resolve;
            setConfirmation({ message, confirmLabel });
        });
    };

    const resolveConfirmation = (confirmed) => {
        const resolve = pending.current;
        pending.current = null;
        setConfirmation(null);
        resolve?.(confirmed);
    };

    return { confirmation, confirm, resolveConfirmation };
}
