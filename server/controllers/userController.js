// Owner: Member 2 (Backend Developer)
const bcrypt = require('bcryptjs');
const User = require('../models/userModel');
const Conversation = require('../models/conversationModel');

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
    if (req.body.about !== undefined) {
      const about = String(req.body.about).trim();
      if (!about || about.length > 140)
        return res.status(400).json({ error: 'About must be 1-140 characters' });
      patch.about = about;
    }
    const user = await User.updateProfile(req.user.id, patch);
    res.json({ user });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Username is already taken' });
    next(err);
  }
};

// GET /api/users/:id  - public profile (no email) for the contact-info screen
exports.getOne = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Bad id' });
    const user = await User.getContact(id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user });
  } catch (err) {
    next(err);
  }
};

// PUT /api/users/me/password  { currentPassword, newPassword }
exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string')
      return res.status(400).json({ error: 'Current and new password are required' });
    if (newPassword.length < 8)
      return res.status(400).json({ error: 'New password must be at least 8 characters' });
    const row = await User.findByIdWithHash(req.user.id);
    if (!row || !(await bcrypt.compare(currentPassword, row.password_hash)))
      return res.status(400).json({ error: 'Current password is incorrect' });
    await User.setPassword(req.user.id, await bcrypt.hash(newPassword, 10));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
};
