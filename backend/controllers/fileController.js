const File = require("../models/File");
const Project = require("../models/Project");

// UPLOAD FILE
const uploadFile = async (req, res) => {
  try {

    const { projectId } = req.body;

    console.log("Body:", req.body);
    console.log("Project ID:", projectId);

    const project = await Project.findById(projectId);

    console.log("Project Found:", project);

    if (!project) {
      return res.status(404).json({
        message: "Project not found",
      });
    }
    console.log("req.file:", req.file);
    // Check if file is uploaded
    if (!req.file) {
      return res.status(400).json({
        message: "No file uploaded",
      });
    }

    // Save file details in MongoDB
    const file = await File.create({
      project: projectId,
      uploadedBy: req.user._id,
      fileName: req.file.filename,
      originalName: req.file.originalname,
      fileType: req.file.mimetype,
      fileSize: req.file.size,
      fileUrl: req.file.path,
    });

    res.status(201).json({
      message: "File uploaded successfully",
      file,
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

module.exports = {
  uploadFile,
};