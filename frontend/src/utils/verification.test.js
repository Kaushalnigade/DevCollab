import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { accessTokenExpiry } from "./authSession.js";
import {
    isEmail,
    normalizeEmail,
    otpDigits,
    registrationError,
    retryAfterDeadline,
    remainingSeconds,
    verifyChallengeResponse,
    verifiedRegistration,
    verifiedRecovery,
    newPasswordError,
} from "./verification.js";

const id = "1a234567-1234-1234-1234-123456789abc";

test("password recovery accepts only a live reset credential", () => {
    const expiresAt = "2030-01-01T12:05:00Z";
    const now = Date.parse("2030-01-01T12:00:00Z");
    const resetCredential = "a".repeat(43);
    const response = { status: 200, data: { resetCredential, expiresAt } };
    assert.deepEqual(verifiedRecovery(response, now), {
        credential: resetCredential,
        expiresAt: Date.parse(expiresAt),
    });
    assert.throws(() => verifiedRecovery(response, Date.parse(expiresAt)));
    assert.throws(() =>
        verifiedRecovery(
            { status: 200, data: { registrationCredential: resetCredential, expiresAt } },
            now
        )
    );
    assert.throws(() => verifiedRecovery({ ...response, status: 202 }, now));
});

test("recovery uses existing password rules without trimming or truncating", () => {
    const original = "  with space  ";
    assert.equal(newPasswordError({ password: original, confirmPassword: original }), "");
    assert.match(
        newPasswordError({ password: original, confirmPassword: original.trim() }),
        /match/
    );
    assert.match(
        newPasswordError({ password: " ".repeat(6), confirmPassword: " ".repeat(6) }),
        /non-space/
    );
    const tooLong = "é".repeat(37);
    assert.match(newPasswordError({ password: tooLong, confirmPassword: tooLong }), /72 bytes/);
});
const challenge = {
    verificationRequired: true,
    verificationId: id,
    expiresAt: "2030-01-01T12:30:00Z",
    otpExpiresAt: "2030-01-01T12:10:00Z",
    resendAvailableAt: "2030-01-01T12:01:00Z",
};

test("registration normalizes email and refuses malformed addresses before submission", () => {
    assert.equal(normalizeEmail(" Person@Example.test "), "person@example.test");
    assert.equal(isEmail("person@example.test"), true);
    for (const email of ["person", "person@example", "<person>@example.test", "a b@example.test"]) {
        assert.equal(isEmail(email), false);
    }
});

test("typing and pasting a code preserves leading zeros and strips separators", () => {
    assert.equal(otpDigits(" 00 123-4 \n"), "001234");
    assert.equal(otpDigits("012345678"), "012345");
    assert.equal(otpDigits("abc"), "");
});

test("verification requires a matching 202 response and coherent server timestamps", () => {
    assert.equal(verifyChallengeResponse({ status: 202, data: challenge }, id).id, id);
    assert.throws(() => verifyChallengeResponse({ status: 200, data: challenge }));
    assert.throws(() => verifyChallengeResponse({ status: 202, data: challenge }, "different"));
    assert.throws(() =>
        verifyChallengeResponse({ status: 202, data: { ...challenge, expiresAt: "bad" } })
    );
});

test("resend timing handles server timestamps and Retry-After by duration or date", () => {
    const now = Date.parse("2030-01-01T12:00:00Z");
    const challengeState = verifyChallengeResponse({ status: 202, data: challenge });
    assert.equal(remainingSeconds(challengeState.resendAvailableAt, now), 60);
    assert.equal(remainingSeconds(challengeState.resendAvailableAt, now + 60_001), 0);
    assert.equal(retryAfterDeadline("10", now), now + 10_000);
    assert.equal(retryAfterDeadline("Tue, 01 Jan 2030 12:00:10 GMT", now), now + 10_000);
    assert.equal(retryAfterDeadline("invalid", now), null);
});

test("registration requires a live credential rather than a login or expired response", () => {
    const registrationCredential = "a".repeat(43);
    const expiresAt = new Date(Date.now() + 60000).toISOString();
    assert.equal(
        verifiedRegistration({ status: 200, data: { registrationCredential, expiresAt } })
            .credential,
        registrationCredential
    );
    assert.throws(() =>
        verifiedRegistration({ status: 200, data: { token: registrationCredential, expiresAt } })
    );
    assert.throws(() =>
        verifiedRegistration({
            status: 200,
            data: { registrationCredential, expiresAt: "2000-01-01T00:00:00Z" },
        })
    );
});

test("completion validates name, whitespace-only passwords, length, and confirmation", () => {
    const valid = { name: " Name ", password: " pass word ", confirmPassword: " pass word " };
    assert.equal(registrationError(valid), "");
    for (const fields of [
        { name: " " },
        { password: "      " },
        { password: "abc" },
        { confirmPassword: "different" },
    ]) {
        assert.ok(registrationError({ ...valid, ...fields }));
    }
});

test("the local session gate rejects OTP ids, credentials, and expired JWT claims", () => {
    const now = 60000;
    const token = (claims) =>
        "header." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".signature";
    const user = { id: "0123456789abcdef01234567", exp: 120, kind: "access" };
    assert.equal(accessTokenExpiry(token(user), now), 120000);
    for (const value of [
        id,
        "a".repeat(43),
        token({ ...user, exp: 60 }),
        token({ ...user, kind: "otp" }),
        "a.%bad.b",
    ]) {
        assert.equal(accessTokenExpiry(value, now), null);
    }
});
