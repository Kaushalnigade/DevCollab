// --------------------------------Main thing of the File is to Start Express Server-----------------------------------

require("dotenv").config(); //Loads the Environemnt Variable

const express = require("express"); //Creates a backend Server
const connectDB = require("./config/db"); //Create --> Runs MongoDB connection & connect to MongoDB atlas
const cors = require("cors");

const allowedOrigins = (process.env.CLIENT_ORIGINS || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const aiHistoryRoutes = require("./routes/aiHistoryRoutes");

const aiRoutes = require("./routes/aiRoutes");
const configRoutes = require("./routes/configRoutes");

const activityRoutes = require("./routes/activityRoutes");

const authRoutes = require("./routes/authRoutes");
const searchRoutes = require("./routes/searchRoutes");

const reviewRoutes = require("./routes/reviewRoutes");

const teamRoutes = require("./routes/teamRoutes");

const invitationRoutes = require("./routes/invitationRoutes");

const projectRoutes = require("./routes/projectRoutes");

const commentRoutes = require("./routes/commentRoutes");

const fileRoutes = require("./routes/fileRoutes");

const notificationRoutes = require("./routes/notificationRoutes");

const reviewActivityRoutes = require("./routes/reviewActivityRoutes");

const { setIO } = require("./utils/socket");

const app = express();

const http = require("http");
const { Server } = require("socket.io");
const setupSocket = require("./socket/socket");

connectDB(); //Connect backend to MongoDB

app.use(express.json()); //Reads the data from the frontend

app.use(cors({ origin: allowedOrigins }));

app.use("/api/ai/history", aiHistoryRoutes);

app.use("/api/auth", authRoutes);
app.use("/api/search", searchRoutes);

app.use("/api/teams", teamRoutes);

app.use("/api/activities", activityRoutes);

app.use("/api/invitations", invitationRoutes);

app.use("/api/reviews", reviewRoutes);

app.use("/api/projects", projectRoutes);

app.use("/api/files", fileRoutes);

app.use("/api/ai", aiRoutes);

app.use("/api/config", configRoutes);

app.use("/api/comments", commentRoutes);

app.use("/api/notifications", notificationRoutes);

app.use("/api/reviews", reviewActivityRoutes);

app.get("/", (req, res) => {
    res.send("DevCollab Backend Running");
});

app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.code === "LIMIT_FILE_SIZE")
        return res.status(413).json({ message: "Each source file must be 1 MB or smaller" });
    if (error.message === "Unsupported source file type")
        return res.status(400).json({ message: error.message });
    console.error("Request failed:", error.message);
    return res.status(500).json({ message: "An unexpected server error occurred" });
});

const PORT = process.env.PORT || 5000;

const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: allowedOrigins,
        methods: ["GET", "POST"],
    },
});

setupSocket(io);

setIO(io);

server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
