import { useEffect, useId, useRef } from "react";
import { TriangleAlert } from "lucide-react";

export default function ConfirmationDialog({ request, onResolve }) {
    const dialog = useRef(null);
    const cancel = useRef(null);
    const titleId = useId();
    const messageId = useId();

    useEffect(() => {
        if (!request || dialog.current.open) return;
        dialog.current.returnValue = "cancel";
        dialog.current.showModal();
        cancel.current.focus();
    }, [request]);

    return (
        <dialog
            ref={dialog}
            aria-labelledby={titleId}
            aria-describedby={messageId}
            onClose={(event) => onResolve(event.currentTarget.returnValue === "confirm")}
            className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-border bg-popover p-5 text-popover-foreground shadow-xl backdrop:bg-foreground/45 sm:p-6"
        >
            {request && (
                <>
                    <div className="flex items-center gap-3">
                        <span className="flex size-9 items-center justify-center rounded-md bg-danger-soft text-danger">
                            <TriangleAlert className="size-4" aria-hidden="true" />
                        </span>
                        <h2 id={titleId} className="font-semibold">
                            {request.confirmLabel}
                        </h2>
                    </div>
                    <p id={messageId} className="mt-3 break-words text-sm text-muted-foreground">
                        {request.message}
                    </p>
                    <form method="dialog" className="mt-5 flex flex-wrap justify-end gap-2">
                        <button
                            type="submit"
                            value="cancel"
                            ref={cancel}
                            className="action-secondary rounded-md px-4 py-2 text-sm font-medium"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            value="confirm"
                            className="rounded-md bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground hover:brightness-90 active:brightness-80"
                        >
                            {request.confirmLabel}
                        </button>
                    </form>
                </>
            )}
        </dialog>
    );
}
