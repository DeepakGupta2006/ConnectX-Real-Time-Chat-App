// Owner: Member 2 (Backend Developer)
const Conversation = require('../models/conversationModel');
const User = require('../models/userModel');
const { addToConversation } = require('../sockets'); // Member 4's helper

exports.list = async (req, res, next) => {
  try {
    res.json({ conversations: await Conversation.listForUser(req.user.id) });
  } catch (err) {
    next(err);
  }
};

// POST /api/conversations/direct  { userId }
exports.createDirect = async (req, res, next) => {
  try {
    const otherId = Number(req.body.userId);
    if (!Number.isInteger(otherId) || otherId === req.user.id)
      return res.status(400).json({ error: 'Choose another user' });
    if (!(await User.findById(otherId))) return res.status(404).json({ error: 'User not found' });

    const { id, created } = await Conversation.findOrCreateDirect(req.user.id, otherId);
    if (created) await addToConversation(req.app.get('io'), id, [req.user.id, otherId]);
    res.status(created ? 201 : 200).json({ conversation: await Conversation.getForUser(id, req.user.id) });
  } catch (err) {
    next(err);
  }
};

// POST /api/conversations/group  { name, memberIds: [..] }
exports.createGroup = async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const memberIds = [...new Set((req.body.memberIds || []).map(Number))].filter(
      (n) => Number.isInteger(n) && n !== req.user.id
    );
    if (name.length < 1 || name.length > 100)
      return res.status(400).json({ error: 'Group name is required (max 100 characters)' });
    if (memberIds.length < 1) return res.status(400).json({ error: 'Add at least one member' });
    if (memberIds.length > 100) return res.status(400).json({ error: 'Too many members' });

    const { id, memberIds: all } = await Conversation.createGroup(name, req.user.id, memberIds);
    await addToConversation(req.app.get('io'), id, all);
    res.status(201).json({ conversation: await Conversation.getForUser(id, req.user.id) });
  } catch (err) {
    if (err.code === '23503') return res.status(400).json({ error: 'One of the members does not exist' });
    next(err);
  }
};
