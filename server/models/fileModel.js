// Owner: Member 3 (Database Developer)
// Uploaded files are stored in PostgreSQL (table `files`) so they are never lost on a restart.
const db = require('../config/db');

exports.save = async ({ name, mimeType, sizeBytes, data, uploadedBy }) => {
  await db.query(
    `INSERT INTO files (name, mime_type, size_bytes, data, uploaded_by) VALUES ($1, $2, $3, $4, $5)`,
    [name, mimeType, sizeBytes, data, uploadedBy]
  );
};

exports.getByName = async (name) => {
  const { rows } = await db.query('SELECT name, mime_type, size_bytes, data FROM files WHERE name = $1', [name]);
  return rows[0] || null;
};
