const setupSocket = (io) => {

    io.on("connection", (socket) => {

        console.log("Client Connected:", socket.id);

        socket.on("joinProject", (projectId) => {

            socket.join(projectId);

            socket.on("sendMessage", (data) => {

                io.to(projectId).emit("receiveMessage", data);

            });

            console.log(
                `${socket.id} joined project ${projectId}`
            );

        });

        socket.on("disconnect", () => {

            console.log("Client Disconnected:", socket.id);

        });

    });

};

module.exports = setupSocket;