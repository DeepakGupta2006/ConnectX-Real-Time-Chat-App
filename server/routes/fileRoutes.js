// Owner: Member 2 (Backend Developer)
// GET /uploads/<name>  ->  the stored file. Names are random, so links are unguessable and can be cached forever.
const path = require('path');
const router = require('express').Router();
const File = require('../models/fileModel');

// What the browser is told the file is, decided by OUR extension allowlist (never by what the uploader claimed).
const TYPES = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
  '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);

router.get('/:name', async (req, res, next) => {
  try {
    const name = req.params.name;
    if (!/^[\w.-]+$/.test(name)) return res.status(404).end();
    const file = await File.getByName(name);
    if (!file) return res.status(404).end();

    const ext = path.extname(name).toLowerCase();
    res.setHeader('Content-Type', TYPES[ext] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    // images and PDFs open in the browser; everything else downloads
    if (!IMAGE_EXT.has(ext) && ext !== '.pdf') res.setHeader('Content-Disposition', 'attachment');
    res.setHeader('Content-Length', file.data.length);
    res.end(file.data);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
