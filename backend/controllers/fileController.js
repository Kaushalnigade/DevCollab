const mongoose = require("mongoose");
const fs = require("fs");
const { resolveStoredUpload } = require("../config/uploadStorage");
const File = require("../models/File");
const Project = require("../models/Project");
const { emitToProject } = require("../utils/socket");
const { isProjectMember } = require("../utils/projectAccess");
const { resolveProjectTeamId } = require("../utils/projectTeams");

const discardTemporaryUpload = async (req) => {
    if (!req.file?.path) return;
    try {
        await fs.promises.unlink(req.file.path);
    } catch {
        /* Ignore already-removed temp files. */
    }
};

// UPLOAD FILE
const uploadFile = async (req, res) => {
    let saved = false;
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

        const clientUploadId =
            typeof req.body.clientUploadId === "string" ? req.body.clientUploadId.trim() : "";
        if (clientUploadId.length > 300) {
            await discardTemporaryUpload(req);
            return res.status(400).json({ message: "Invalid upload key" });
        }
        if (clientUploadId) {
            const existingFile = await File.findOne({ clientUploadId });
            if (existingFile) {
                await discardTemporaryUpload(req);
                if (
                    existingFile.project.toString() !== projectId ||
                    existingFile.uploadedBy.toString() !== req.user._id.toString() ||
                    existingFile.team?.toString() !== teamSelection.teamId
                )
                    return res.status(409).json({ message: "This upload key was already used" });
                const safeExistingFile = existingFile.toObject();
                delete safeExistingFile.fileUrl;
                return res
                    .status(200)
                    .json({ message: "File was already uploaded", file: safeExistingFile });
            }
        }

        // Save file details in MongoDB
        const file = await File.create({
            clientUploadId: clientUploadId || undefined,
            project: projectId,
            team: teamSelection.teamId,
            uploadedBy: req.user._id,
            fileName: req.file.filename,
            originalName: req.file.originalname,
            fileType: req.file.mimetype,
            fileSize: req.file.size,
            fileUrl: req.file.path,
        });
        saved = true;

        // Send real-time file upload event
        const populatedFile = await File.findById(file._id)
            .select("-fileUrl")
            .populate("uploadedBy", "name email")
            .populate("team", "name");

        await emitToProject(projectId, "fileUploaded", populatedFile);

        res.status(201).json({
            message: "File uploaded successfully",
            file: populatedFile,
        });
    } catch {
        if (!saved) await discardTemporaryUpload(req);
        return res.status(500).json({ message: "Could not upload file" });
    }
};

const getProjectFiles = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!mongoose.isObjectIdOrHexString(projectId)) {
            return res.status(400).json({ message: "Invalid project ID" });
        }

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
            .select("-fileUrl -clientUploadId")
            .populate("uploadedBy", "name email")
            .populate("team", "name")
            .sort({
                createdAt: -1,
            });

        res.status(200).json({
            totalFiles: files.length,
            files,
        });
    } catch {
        return res.status(500).json({ message: "Could not list project files" });
    }
};

const downloadFile = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    try {
        const { fileId } = req.params;
        if (!mongoose.isObjectIdOrHexString(fileId)) {
            return res.status(400).json({ message: "Invalid file ID" });
        }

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

        const source = resolveStoredUpload(file, req.app.locals.uploadDirectory);
        const entry = await fs.promises.lstat(source);
        if (!entry.isFile()) return res.status(404).json({ message: "Stored file not found" });
        return res.download(source, file.originalName, { cacheControl: false }, (error) => {
            if (!error) return;
            if (!res.headersSent && error.status === 404) {
                return res.status(404).json({ message: "Stored file not found" });
            }
            return next(error);
        });
    } catch (error) {
        if (error.code === "ENOENT") {
            return res.status(404).json({ message: "Stored file not found" });
        }
        return res.status(500).json({ message: "Could not download file" });
    }
};

const deleteFile = async (req, res) => {
    try {
        const { fileId } = req.params;
        if (!mongoose.isObjectIdOrHexString(fileId)) {
            return res.status(400).json({ message: "Invalid file ID" });
        }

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

        try {
            await fs.promises.unlink(resolveStoredUpload(file, req.app.locals.uploadDirectory));
        } catch (error) {
            if (error.code !== "ENOENT") throw error;
        }

        await File.findByIdAndDelete(fileId);

        res.status(200).json({
            message: "File deleted successfully",
        });
    } catch {
        return res.status(500).json({ message: "Could not delete file" });
    }
};

module.exports = {
    uploadFile,
    getProjectFiles,
    downloadFile,
    deleteFile,
};
