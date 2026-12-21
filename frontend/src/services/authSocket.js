import { io } from "socket.io-client";
import api, { SOCKET_URL } from "./api";

export function connectAuthenticatedSocket(token) {
    const socket = io(SOCKET_URL, { auth: { token } });
    // Server disconnects can signal token revocation. A transient transport error should not log out.
    const controller = new AbortController();
    const verifySession = () =>
        api
            .get("/auth/me", {
                headers: { Authorization: "Bearer " + token },
                signal: controller.signal,
            })
            .catch(() => {});
    const onDisconnect = (reason) => {
        if (reason === "io server disconnect") verifySession();
    };
    socket.on("connect_error", verifySession);
    socket.on("disconnect", onDisconnect);
    return {
        socket,
        close() {
            controller.abort();
            socket.off("connect_error", verifySession);
            socket.off("disconnect", onDisconnect);
            socket.disconnect();
        },
    };
}
