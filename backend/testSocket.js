const { io } = require("socket.io-client");

const socket = io("http://localhost:5000");

socket.on("connect", () => {
    console.log("Connected");
    console.log(socket.id);
});

socket.on("disconnect", () => {
    console.log("Disconnected");
});