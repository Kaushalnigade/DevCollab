const http = require("http");
const { Server } = require("socket.io");
const { io: createClient } = require("socket.io-client");
const setupSocket = require("../../socket/socket");
const { setIO } = require("../../utils/socket");

const startSocketTestServer = async (app) => {
    const server = http.createServer(app);
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();
    if (!address || typeof address === "string") {
        await new Promise((resolve) => server.close(resolve));
        throw new Error("Could not determine the loopback test server port");
    }

    const ioServer = new Server(server, {
        cors: { origin: "http://127.0.0.1", methods: ["GET", "POST"] },
    });
    setupSocket(ioServer);
    setIO(ioServer);
    const clients = new Set();
    const url = `http://127.0.0.1:${address.port}`;

    return {
        url,
        connectedClientsFor(userId) {
            return ioServer.sockets.adapter.rooms.get("user:" + userId)?.size || 0;
        },
        createClient(token) {
            const client = createClient(url, {
                auth: { token },
                forceNew: true,
                transports: ["websocket"],
            });
            clients.add(client);
            client.once("disconnect", () => clients.delete(client));
            return client;
        },
        async close() {
            for (const client of clients) {
                client.disconnect();
            }
            clients.clear();
            setIO(null);
            await new Promise((resolve) => ioServer.close(resolve));
        },
    };
};

module.exports = { startSocketTestServer };
