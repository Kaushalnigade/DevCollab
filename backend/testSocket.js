const { io } = require("socket.io-client");

const socket = io("http://localhost:5000");

socket.on("connect", () => {

    console.log("Connected");

    socket.emit(
        "registerUser",
        "6a4f8a227a0228845f27bc88"
    );

});

socket.on("newNotification", (notification) => {

    console.log("Notification Received");

    console.log(notification);

});