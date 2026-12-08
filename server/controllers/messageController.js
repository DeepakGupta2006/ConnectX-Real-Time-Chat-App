// Owner: Member 2 (Backend Developer)
// Sending / editing / deleting happens over Socket.IO (Member 4).
// This REST endpoint loads history (with pagination) when a chat is opened.
const Conversation = require('../models/conversationModel');
const Message = require('../models/messageModel');

// GET /api/conversations/:id/messages?before=<messageId>&limit=30
exports.list = async (req, res, next) => {
  try {
    const conversationId = Number(req.params.id);
    if (!Number.isInteger(conversationId)) return res.status(400).json({ error: 'Bad id' });
    if (!(await Conversation.isMember(conversationId, req.user.id)))
      return res.status(403).json({ error: 'You are not part of this conversation' });

    const before = req.query.before ? Number(req.query.before) : null;
    const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
    res.json(await Message.listByConversation(conversationId, before, limit));
  } catch (err) {
    next(err);
  }
};

// GET /api/conversations/:id/media  - shared photos & files
exports.media = async (req, res, next) => {
  try {
    const conversationId = Number(req.params.id);
    if (!Number.isInteger(conversationId)) return res.status(400).json({ error: 'Bad id' });
    if (!(await Conversation.isMember(conversationId, req.user.id)))
      return res.status(403).json({ error: 'You are not part of this conversation' });
    res.json({ media: await Message.mediaOf(conversationId) });
  } catch (err) {
    next(err);
  }
};
