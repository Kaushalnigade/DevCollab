const allowedAtlasOptions = new Map([
    ["authSource", (value) => value === "admin"],
    ["retryWrites", (value) => value === "true"],
    ["w", (value) => value === "majority"],
]);

function hasIsolatedAtlasTarget(uri, expectedHost) {
    if (!/^[a-z0-9.-]+\.mongodb\.net$/.test(expectedHost ?? "")) {
        return false;
    }

    try {
        const target = new URL(uri);
        const options = [...target.searchParams];
        return (
            target.protocol === "mongodb+srv:" &&
            target.hostname === expectedHost &&
            !target.port &&
            !target.hash &&
            target.pathname === "/devcollab_demo" &&
            decodeURIComponent(target.username) === "devcollab_demo_app" &&
            Boolean(target.password) &&
            new Set(options.map(([name]) => name)).size === options.length &&
            options.every(([name, value]) => allowedAtlasOptions.get(name)?.(value))
        );
    } catch {
        return false;
    }
}

if (require.main === module) {
    const { HOST, MONGODB_URI, DEVCOLLAB_DEMO_ATLAS_HOST } = process.env;
    if (HOST !== "127.0.0.1" || !hasIsolatedAtlasTarget(MONGODB_URI, DEVCOLLAB_DEMO_ATLAS_HOST)) {
        console.error("Demo startup refused. Check the loopback binding and pinned Atlas target.");
        process.exitCode = 1;
    }
}

module.exports = { hasIsolatedAtlasTarget };
