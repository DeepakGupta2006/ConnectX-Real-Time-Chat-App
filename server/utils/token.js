// Owner: Member 2 (Backend Developer)
const jwt = require('jsonwebtoken');

exports.sign = (user) =>
  jwt.sign({ id: user.id, username: user.username }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });

// Throws if invalid/expired. Used by both the REST middleware and Socket.IO.
exports.verify = (token) => jwt.verify(token, process.env.JWT_SECRET);
