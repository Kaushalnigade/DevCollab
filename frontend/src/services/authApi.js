import api from "./api";

export async function fetchAuthCapabilities(signal) {
    const { data } = await api.get("/config/auth", { signal, anonymous: true, timeout: 10000 });
    if (typeof data?.emailVerificationEnabled !== "boolean") {
        throw new Error("Invalid authentication configuration");
    }
    return data.emailVerificationEnabled;
}

export const submitAuth = (path, body, signal) =>
    api.post("/auth" + path, body, { signal, anonymous: true, timeout: 45000 });
