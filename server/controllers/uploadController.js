// Owner: Member 2 (Backend Developer)
// multer has already saved the file by the time this runs.
exports.uploadFile = (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file received' });
  res.status(201).json({
    file_url: `/uploads/${req.file.filename}`,
    file_name: req.file.originalname.slice(0, 200),
    mime_type: req.file.mimetype,
    size_bytes: req.file.size,
  });
};
