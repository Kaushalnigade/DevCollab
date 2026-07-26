               //Main thing of the File is to Start Express Server
require("dotenv").config();    //Loads the Environemnt Variable 

const express = require("express"); //Creates a backend Server
const connectDB = require("./config/db"); //Create --> Runs MongoDB connection & connect to MongoDB atlas

const authRoutes = require("./routes/authRoutes");

const reviewRoutes = require("./routes/reviewRoutes");
const teamRoutes = require("./routes/teamRoutes");

const invitationRoutes = require("./routes/invitationRoutes");

const projectRoutes = require("./routes/projectRoutes");

const commentRoutes = require("./routes/commentRoutes");

const notificationRoutes = require("./routes/notificationRoutes");

const activityRoutes = require("./routes/activityRoutes");

const app = express();

connectDB();    //Connect backend to MongoDB 

app.use(express.json()); //Reads the data from the frontend 

app.use("/api/auth", authRoutes);

app.use("/api/teams", teamRoutes);

app.use("/api/invitations", invitationRoutes);

app.use("/api/reviews", reviewRoutes);

app.use("/api/projects", projectRoutes);

app.use("/api/comments", commentRoutes);

app.use("/api/activities", activityRoutes);

app.use("/api/notifications", notificationRoutes);

app.get("/", (req, res) => {
  res.send("DevCollab Backend Running");
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {     //Start Server 
  console.log(`Server running on port ${PORT}`);
});