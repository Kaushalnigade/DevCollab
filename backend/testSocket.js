const { io } = require("socket.io-client");

const socket = io("http://localhost:5000");

socket.on("connect", () => {

    console.log("Connected");

    socket.emit(
        "joinProject",
        "6a5a744140467069cf13086e"
    );

});

socket.on("fileUploaded", (file) => {

    console.log("File Uploaded");

    console.log(file);

});