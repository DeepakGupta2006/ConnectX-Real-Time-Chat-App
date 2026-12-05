// Owner: Member 2 (Backend Developer)
// File uploads (multer). The file is kept in memory just long enough for uploadController to save
// it in the database (table `files`). That way photos and attachments survive host restarts.
// They are served back at /uploads/<name> (see routes/fileRoutes.js).
const multer = require('multer');
const path = require('path');

// Only these extensions are accepted (blocks .html/.svg/.js that could run scripts).
const ALLOWED = new Set([
  '.jpg', '.jpeg', '.png', '.gif', '.webp',
  '.pdf', '.txt', '.csv', '.md',
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.zip',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 }, // 10 MB
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED.has(ext)) return cb(null, true);
    cb(new Error('This file type is not allowed'));
  },
});

module.exports = upload;
