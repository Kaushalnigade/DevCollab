const { io } = require("socket.io-client");

const token = process.env.TEST_AUTH_TOKEN;
if (!token) throw new Error("Set TEST_AUTH_TOKEN to a valid login token before running this diagnostic.");

const socket = io("http://localhost:5000", { auth: { token } });

const PROJECT_ID = "6a5a744140467069cf13086e";

const REVIEW_ID = "6a6105ddc061fdb8a55ca912";


socket.on("connect", () => {

    console.log("=================================");
    console.log("Socket Connected");
    console.log("Socket ID:", socket.id);
    console.log("=================================");

    console.log("Sending joinProject...");
    socket.emit("joinProject", PROJECT_ID);

    console.log("Sending joinReview...");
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

socket.on("aiReviewCompleted", (data) => {
    console.log("\n🤖 AI REVIEW COMPLETED");
    console.log(data);
});

socket.on("fileUploaded", (file) => {

    console.log("\n📁 FILE UPLOADED");

    console.log(file);

});

socket.on("disconnect", () => {

    console.log("\nSocket Disconnected");

});
