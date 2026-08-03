const onlineUsers = new Map();

const setupSocket = (io) => {

    io.on("connection", (socket) => {

        console.log("Client Connected:", socket.id);

        onlineUsers.set(socket.id, true);

        console.log("Online Users:",
            onlineUsers.size
);

        socket.on("joinProject", (projectId) => {

            socket.join(projectId);

            socket.on("sendMessage", (data) => {

                io.to(projectId).emit("receiveMessage", data);

            });

            socket.on("leaveProject", (projectId) => {

                socket.leave(projectId);

            console.log(
                `${socket.id} left project ${projectId}`
            );

});

            console.log(
                `${socket.id} joined project ${projectId}`
            );

        });

        socket.on("disconnect", () => {

            console.log("Client Disconnected:", socket.id);

            onlineUsers.delete(socket.id);

        console.log("Online Users:",
            onlineUsers.size
        );

        });

    });

};

module.exports = setupSocket;