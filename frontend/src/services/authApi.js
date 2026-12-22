import api from "./api";

export async function fetchAuthOptions(signal) {
    const { data } = await api.get("/config/auth", { signal, anonymous: true, timeout: 10000 });
    if (typeof data?.emailVerificationEnabled !== "boolean") {
        throw new Error("Invalid authentication configuration");
    }
    return {
        enabled: data.emailVerificationEnabled,
        accountManagement: data.emailVerificationEnabled && data.accountManagementEnabled === true,
    };
}

export const fetchAuthCapabilities = async (signal) => (await fetchAuthOptions(signal)).enabled;

export const submitAuth = (path, body, signal) =>
    api.post("/auth" + path, body, { signal, anonymous: true, timeout: 45000 });

export const submitEmailChange = (path, body, signal) =>
    api.post("/auth/email/change/" + path, body, {
        signal,
        timeout: path === "confirm" ? 10000 : 45000,
    });
