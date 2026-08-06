const { io } = require("socket.io-client");

const socket = io("http://localhost:5000");

socket.on("connect", () => {

    console.log("Connected");

    socket.emit(
        "joinProject",
        "6a6105ddc061fdb8a55ca912"
    );

});

socket.on("newComment", (comment) => {

    console.log("New Comment Received");

    console.log(comment);

});