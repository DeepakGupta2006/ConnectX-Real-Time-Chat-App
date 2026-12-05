// Owner: Member 2 (Backend Developer)
// multer has put the file in memory; store it in PostgreSQL and hand back a /uploads/<name> link.
const path = require('path');
const crypto = require('crypto');
const File = require('../models/fileModel');

exports.uploadFile = async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file received' });
    const ext = path.extname(req.file.originalname).toLowerCase();
    const name = `${crypto.randomBytes(16).toString('hex')}${ext}`;
    await File.save({
      name,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      data: req.file.buffer,
      uploadedBy: req.user.id,
    });
    res.status(201).json({
      file_url: `/uploads/${name}`,
      file_name: req.file.originalname.slice(0, 200),
      mime_type: req.file.mimetype,
      size_bytes: req.file.size,
    });
  } catch (err) {
    next(err);
  }
};
