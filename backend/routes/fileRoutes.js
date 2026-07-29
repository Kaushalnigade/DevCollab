router.post(
  "/upload",
  protect,
  (req, res, next) => {
    console.log("Content-Type:", req.headers["content-type"]);
    next();
  },
  upload.single("file"),
  uploadFile
);