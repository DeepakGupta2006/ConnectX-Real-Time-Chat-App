// Owner: Member 2 (Backend Developer)
const User = require('../models/userModel');

exports.me = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user });
  } catch (err) {
    next(err);
  }
};

exports.search = async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ users: [] });
    res.json({ users: await User.search(q, req.user.id) });
  } catch (err) {
    next(err);
  }
};

exports.updateMe = async (req, res, next) => {
  try {
    const patch = {};
    if (req.body.username !== undefined) {
      const username = String(req.body.username).trim();
      if (username.length < 3 || username.length > 30)
        return res.status(400).json({ error: 'Username must be 3-30 characters' });
      patch.username = username;
    }
    if (req.body.avatar_url !== undefined) {
      const url = req.body.avatar_url;
      // only allow our own uploaded files (or clearing the avatar)
      if (url !== null && !(typeof url === 'string' && /^\/uploads\/[\w.-]+$/.test(url)))
        return res.status(400).json({ error: 'Invalid avatar' });
      patch.avatar_url = url;
    }
    const user = await User.updateProfile(req.user.id, patch);
    res.json({ user });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Username is already taken' });
    next(err);
  }
};
