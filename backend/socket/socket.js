const setupSocket = (io) => {

    io.on("connection", (socket) => {

        console.log("=================================");
        console.log("Client Connected");
        console.log("Socket ID:", socket.id);
        console.log("=================================");

        socket.on("disconnect", () => {

            console.log("=================================");
            console.log("Client Disconnected");
            console.log("Socket ID:", socket.id);
            console.log("=================================");

        });

    });

};

module.exports = setupSocket;