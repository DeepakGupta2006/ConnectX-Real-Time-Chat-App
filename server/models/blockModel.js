// Owner: Member 3 (Database Developer)
const db = require('../config/db');

exports.block = (blockerId, blockedId) =>
  db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [blockerId, blockedId]);

exports.unblock = (blockerId, blockedId) =>
  db.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [blockerId, blockedId]);

// has `blockerId` blocked `blockedId`?
exports.isBlockedBy = async (blockerId, blockedId) => {
  const { rowCount } = await db.query('SELECT 1 FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [blockerId, blockedId]);
  return rowCount > 0;
};

// blocked in either direction?
exports.either = async (a, b) => {
  const { rowCount } = await db.query(
    'SELECT 1 FROM blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)',
    [a, b]
  );
  return rowCount > 0;
};

// ids of the people I blocked
exports.listIds = async (blockerId) => {
  const { rows } = await db.query('SELECT blocked_id FROM blocks WHERE blocker_id = $1', [blockerId]);
  return rows.map((r) => r.blocked_id);
};

// the other person of a one-to-one chat (null for groups)
exports.directPeer = async (conversationId, userId) => {
  const { rows } = await db.query(
    `SELECT cm.user_id
       FROM conversations c
       JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id <> $2
      WHERE c.id = $1 AND NOT c.is_group`,
    [conversationId, userId]
  );
  return rows[0]?.user_id ?? null;
};

// do the two people have a one-to-one chat together? (calls are only allowed between contacts)
exports.haveDirectChat = async (a, b) => {
  const { rowCount } = await db.query(
    `SELECT 1 FROM conversations c
       JOIN conversation_members x ON x.conversation_id = c.id AND x.user_id = $1
       JOIN conversation_members y ON y.conversation_id = c.id AND y.user_id = $2
      WHERE NOT c.is_group`,
    [a, b]
  );
  return rowCount > 0;
};
