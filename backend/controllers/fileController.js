const mongoose = require("mongoose");
const fs = require("fs");
const File = require("../models/File");
const Project = require("../models/Project");
const { getIO } = require("../utils/socket");
const { isProjectMember } = require("../utils/projectAccess");
const { resolveProjectTeamId } = require("../utils/projectTeams");
const { projectRoom } = require("../utils/socketRooms");

const discardTemporaryUpload = async (req) => {
  if (!req.file?.path) return;
  try { await fs.promises.unlink(req.file.path); } catch { /* Ignore already-removed temp files. */ }
};

// UPLOAD FILE
const uploadFile = async (req, res) => {
  try {

    const { projectId, teamId } = req.body;
    if (!mongoose.Types.ObjectId.isValid(projectId)) {
      await discardTemporaryUpload(req);
      return res.status(400).json({ message: "Invalid project ID" });
    }

    const project = await Project.findById(projectId);

    if (!project) {
      await discardTemporaryUpload(req);
      return res.status(404).json({ message: "Project not found" });
    }

    if (!(await isProjectMember(project, req.user._id))) {
      await discardTemporaryUpload(req);
      return res.status(403).json({ message: "You are not a member of this project" });
    }

    const teamSelection = resolveProjectTeamId(project, teamId);
    if (teamSelection.error) {
      await discardTemporaryUpload(req);
      return res.status(400).json({ message: teamSelection.error });
    }

    // Check if file is uploaded
    if (!req.file) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    // Save file details in MongoDB
    const file = await File.create({
      project: projectId,
      team: teamSelection.teamId,
      uploadedBy: req.user._id,
      fileName: req.file.filename,
      originalName: req.file.originalname,
      fileType: req.file.mimetype,
      fileSize: req.file.size,
      fileUrl: req.file.path,
    });

    // Send real-time file upload event
    const io = getIO();

    const populatedFile = await File.findById(file._id)
      .populate("uploadedBy", "name email")
      .populate("team", "name");

    io.to(projectRoom(projectId)).emit(
      "fileUploaded",
      populatedFile
    );

    res.status(201).json({
      message: "File uploaded successfully",
      file: populatedFile,
    });

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const getProjectFiles = async (req, res) => {
  try {
    const { projectId } = req.params;

    // Check project exists
    const project = await Project.findById(projectId);

    if (!project) {
      return res.status(404).json({
        message: "Project not found",
      });
    }

    if (!(await isProjectMember(project, req.user._id))) {
      return res.status(403).json({ message: "You are not a member of this project" });
    }

    // Get all files of the project
    const files = await File.find({
      project: projectId,
    })
      .populate("uploadedBy", "name email")
      .populate("team", "name")
      .sort({
        createdAt: -1,
      });

    res.status(200).json({
      totalFiles: files.length,
      files,
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const downloadFile = async (req, res) => {
  try {
    const { fileId } = req.params;

    const file = await File.findById(fileId);

    if (!file) {
      return res.status(404).json({
        message: "File not found",
      });
    }

    const project = await Project.findById(file.project);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!(await isProjectMember(project, req.user._id))) {
      return res.status(403).json({ message: "You are not a member of this project" });
    }

    res.download(file.fileUrl, file.originalName);
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const deleteFile = async (req, res) => {
  try {
    const { fileId } = req.params;

    const file = await File.findById(fileId);

    if (!file) {
      return res.status(404).json({
        message: "File not found",
      });
    }

    const project = await Project.findById(file.project);
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!(await isProjectMember(project, req.user._id))) {
      return res.status(403).json({ message: "You are not a member of this project" });
    }

    const fs = require("fs");

    if (fs.existsSync(file.fileUrl)) {
      fs.unlinkSync(file.fileUrl);
    }

    await File.findByIdAndDelete(fileId);

    res.status(200).json({
      message: "File deleted successfully",
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

module.exports = {
  uploadFile,
  getProjectFiles,
  downloadFile,
  deleteFile,
};