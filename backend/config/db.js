const dns = require("dns"); //Main thing is to MongoDB (Database)
const mongoose = require("mongoose");

dns.setServers(["8.8.8.8", "8.8.4.4"]);

const connectDB = async () => {
    try {
        await mongoose.connect(process.env.MONGODB_URI);

        console.log("MongoDB Connected ! ");
    } catch (error) {
        console.error("Database Connection Error:");
        process.exit(1);
    }
};

module.exports = connectDB;
