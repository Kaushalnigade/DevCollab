const onlineUsers = new Map();

const setupSocket = (io) => {

    io.on("connection", (socket) => {

        console.log("Client Connected:", socket.id);

        onlineUsers.set(socket.id, true);

        console.log("Online Users:",
            onlineUsers.size
        );

        console.log("Online Users:", onlineUsers.size);

        socket.on("registerUser", (userId) => {

        console.log("========== REGISTER EVENT ==========");
        console.log("User ID:", userId);

        socket.join(userId);

        console.log(`User ${userId} registered for notifications`);

});

        // JOIN PROJECT ROOM
        socket.on("joinProject", (projectId) => {

            socket.join(projectId);

            console.log(
            `${socket.id} joined project ${projectId}`
        );

        });


// LEAVE PROJECT ROOM
        socket.on("leaveProject", (projectId) => {

            socket.leave(projectId);

            console.log(
            `${socket.id} left project ${projectId}`
            );

        });


// JOIN REVIEW ROOM
        socket.on("joinReview", (reviewId) => {

        socket.join(reviewId);

        console.log(
            `${socket.id} joined review ${reviewId}`
        );

        });


// LEAVE REVIEW ROOM
        socket.on("leaveReview", (reviewId) => {

            socket.leave(reviewId);

            console.log(
                `${socket.id} left review ${reviewId}`
            );

        });


// PROJECT CHAT
        socket.on("sendMessage", ({ projectId, data }) => {

            io.to(projectId).emit(
                "receiveMessage",
            data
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