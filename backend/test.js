const mongoose = require("mongoose");
require("dotenv").config();

console.log("Trying to connect...");

mongoose.connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("SUCCESS");
    process.exit(0);
  })
  .catch((err) => {
    console.error("FAILED:");
    console.error(err);
    process.exit(1);
  });