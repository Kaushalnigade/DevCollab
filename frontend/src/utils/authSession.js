export function accessTokenExpiry(token, now = Date.now()) {
    if (typeof token !== "string" || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
    try {
        const { id, exp, kind } = JSON.parse(
            atob(token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/"))
        );
        return /^[a-f\d]{24}$/i.test(id || "") &&
            (kind === undefined || kind === "access") &&
            Number.isSafeInteger(exp) &&
            exp * 1000 > now
            ? exp * 1000
            : null;
    } catch {
        return null;
    }
}

export const AUTH_REJECTED = "devcollab:auth-rejected";

export function rejectSession(token) {
    if (token && sessionStorage.getItem("token") === token) {
        window.dispatchEvent(new CustomEvent(AUTH_REJECTED, { detail: token }));
    }
}
