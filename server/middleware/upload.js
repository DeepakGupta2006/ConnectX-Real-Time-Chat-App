// Owner: Member 2 (Backend Developer)
// File uploads (multer). Files are stored in server/uploads and served at /uploads/<name>.
// NOTE: free hosts wipe local disks on redeploy - swap this for S3/Cloudinary in production.
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');

// Only these extensions are accepted (blocks .html/.svg/.js that could run scripts).
const ALLOWED = new Set([
  '.jpg', '.jpeg', '.png', '.gif', '.webp',
  '.pdf', '.txt', '.csv', '.md',
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.zip',
]);

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomBytes(16).toString('hex')}${ext}`);
  },
});

module.exports = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 }, // 10 MB
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED.has(ext)) return cb(null, true);
    cb(new Error('This file type is not allowed'));
  },
});

module.exports.UPLOAD_DIR = UPLOAD_DIR;
