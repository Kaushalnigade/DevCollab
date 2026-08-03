const { io } = require("socket.io-client");

const socket = io("http://localhost:5000");

socket.on("connect", () => {

    console.log("Connected");

    socket.emit(
        "joinProject",
        "DevCollab_Project_001"
    );

    setTimeout(() => {

        socket.emit("sendMessage", {
            sender: "Kaushal",
            message: "Hello DevCollab!"
        });

    }, 2000);

    setTimeout(() => {

        socket.emit(
            "leaveProject",
            "DevCollab_Project_001"
        );

    }, 5000);

});

socket.on("receiveMessage", (data) => {

    console.log(data);

});