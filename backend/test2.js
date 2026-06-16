const dns = require("dns");

// Force Google DNS
dns.setServers(["8.8.8.8", "8.8.4.4"]);

const mongoose = require("mongoose");
require("dotenv").config();

console.log("Trying to connect...");

mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("SUCCESS - MongoDB Connected");
    process.exit(0);
  })
  .catch((err) => {
    console.log("FAILED");
    console.log(err);
    process.exit(1);
  });