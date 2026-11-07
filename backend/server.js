// --------------------------------Main thing of the File is to Start Express Server-----------------------------------

require("dotenv").config();    //Loads the Environemnt Variable 

const express = require("express"); //Creates a backend Server
const connectDB = require("./config/db"); //Create --> Runs MongoDB connection & connect to MongoDB atlas
const cors = require("cors");

const aiHistoryRoutes = require("./routes/aiHistoryRoutes");

const aiRoutes = require("./routes/aiRoutes");

const activityRoutes = require("./routes/activityRoutes");

const authRoutes = require("./routes/authRoutes");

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

const path = require("path");

const http = require("http");
const { Server } = require("socket.io");
const setupSocket = require("./socket/socket");

connectDB();    //Connect backend to MongoDB 

app.use(express.json()); //Reads the data from the frontend 

app.use(cors());

app.use("/api/ai/history", aiHistoryRoutes);

app.use("/api/auth", authRoutes);

app.use("/api/teams", teamRoutes);

app.use("/api/activities", activityRoutes);

app.use("/api/invitations", invitationRoutes);

app.use("/api/reviews", reviewRoutes);

app.use("/api/projects", projectRoutes);

app.use("/api/files", fileRoutes);

app.use("/api/ai", aiRoutes);

app.use("/api/comments", commentRoutes);

app.use("/api/notifications", notificationRoutes);

app.use("/api/reviews", reviewActivityRoutes);

app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.get("/", (req, res) => {
  res.send("DevCollab Backend Running");
});

const PORT = process.env.PORT || 5000;

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

setupSocket(io);

setIO(io);

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});