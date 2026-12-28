const assert = require("node:assert/strict");
const { test } = require("node:test");
const { hasIsolatedAtlasTarget } = require("./check-demo-config.cjs");

const demoHost = "demo.example.mongodb.net";
const demoUri = `mongodb+srv://devcollab_demo_app:synthetic%21@${demoHost}/devcollab_demo`;

test("accepts the exact demo cluster, database and runtime user", () => {
    assert.ok(hasIsolatedAtlasTarget(demoUri, demoHost));
    assert.ok(
        hasIsolatedAtlasTarget(`${demoUri}?authSource=admin&retryWrites=true&w=majority`, demoHost)
    );
});

test("rejects an unpinned cluster, wrong database or user, and an empty password", () => {
    for (const uri of [
        demoUri.replace(demoHost, "development.example.mongodb.net"),
        demoUri.replace("/devcollab_demo", "/test"),
        demoUri.replace("devcollab_demo_app", "operator"),
        demoUri.replace(":synthetic%21", ""),
    ]) {
        assert.equal(hasIsolatedAtlasTarget(uri, demoHost), false);
    }
    assert.equal(hasIsolatedAtlasTarget(demoUri, "example.test"), false);
});

test("rejects insecure or ambiguous connection options", () => {
    for (const query of [
        "tls=false",
        "tlsAllowInvalidCertificates=true",
        "authSource=test",
        "retryWrites=true&retryWrites=false",
    ]) {
        assert.equal(hasIsolatedAtlasTarget(`${demoUri}?${query}`, demoHost), false);
    }
    assert.equal(hasIsolatedAtlasTarget(`${demoUri}#fragment`, demoHost), false);
    assert.equal(hasIsolatedAtlasTarget(demoUri.replace("+srv", ""), demoHost), false);
});
