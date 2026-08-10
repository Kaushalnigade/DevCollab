const { io } = require("socket.io-client");

const socket = io("http://localhost:5000");

const USER_ID = "6a4f8a227a0228845f27bc88";

const PROJECT_ID = "6a5a744140467069cf13086e";

const REVIEW_ID = "6a6105ddc061fdb8a55ca912";


socket.on("connect", () => {

    console.log("=================================");
    console.log("Socket Connected");
    console.log("Socket ID:", socket.id);
    console.log("=================================");

    socket.emit("registerUser", USER_ID);

    socket.emit("joinProject", PROJECT_ID);

    socket.emit("joinReview", REVIEW_ID);

    socket.emit("registerUser", USER_ID);

    socket.emit("joinProject", PROJECT_ID);

    socket.emit("joinReview", REVIEW_ID);

});

socket.on("newNotification", (notification) => {

    console.log("\n🔔 NEW NOTIFICATION");

    console.log(notification);

});

socket.on("newComment", (comment) => {

    console.log("\n💬 NEW COMMENT");

    console.log(comment);

});

socket.on("reviewStatusUpdated", (review) => {

    console.log("\n📋 REVIEW STATUS UPDATED");

    console.log(review);

});

socket.on("fileUploaded", (file) => {

    console.log("\n📁 FILE UPLOADED");

    console.log(file);

});

socket.on("disconnect", () => {

    console.log("\nSocket Disconnected");

});