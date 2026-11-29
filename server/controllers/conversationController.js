// Owner: Member 2 (Backend Developer)
const Conversation = require('../models/conversationModel');
const User = require('../models/userModel');
const { addToConversation, membersChanged } = require('../sockets'); // Member 4's helpers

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

// ---- group members -------------------------------------------------------------
// Loads the group and checks that the caller belongs to it (404 otherwise, so
// outsiders cannot even tell that the group exists).
async function loadGroup(req, res) {
  const id = Number(req.params.id);
  const group = Number.isInteger(id) ? await Conversation.getBasic(id) : null;
  if (!group || !group.is_group || !(await Conversation.isMember(id, req.user.id))) {
    res.status(404).json({ error: 'Group not found' });
    return null;
  }
  return group;
}

// POST /api/conversations/:id/members  { userIds: [..] }   - any member can add people
exports.addMembers = async (req, res, next) => {
  try {
    const group = await loadGroup(req, res);
    if (!group) return;
    const userIds = [...new Set((req.body.userIds || []).map(Number))].filter(Number.isInteger);
    if (userIds.length < 1) return res.status(400).json({ error: 'Choose at least one person' });
    if (userIds.length > 50) return res.status(400).json({ error: 'Too many people at once' });

    const added = await Conversation.addMembers(group.id, userIds);
    if (added.length) await membersChanged(req.app.get('io'), group.id, { added });
    res.json({ added, conversation: await Conversation.getForUser(group.id, req.user.id) });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/conversations/:id/members/:userId
//   - removing yourself = leaving the group (always allowed)
//   - removing somebody else needs the group admin (the creator)
exports.removeMember = async (req, res, next) => {
  try {
    const group = await loadGroup(req, res);
    if (!group) return;
    const target = Number(req.params.userId);
    if (!Number.isInteger(target)) return res.status(400).json({ error: 'Invalid user' });
    if (target !== req.user.id && group.created_by !== req.user.id)
      return res.status(403).json({ error: 'Only the group admin can remove members' });

    if (!(await Conversation.removeMember(group.id, target)))
      return res.status(404).json({ error: 'That person is not in this group' });
    if (target === group.created_by) await Conversation.reassignAdmin(group.id);

    await membersChanged(req.app.get('io'), group.id, { removed: [target] });
    const left = target === req.user.id;
    res.json({ conversation: left ? null : await Conversation.getForUser(group.id, req.user.id) });
  } catch (err) {
    next(err);
  }
};
