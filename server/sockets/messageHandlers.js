// Owner: Member 4 (Real-Time Developer)
// Everything a connected user can do: send/edit/delete messages, typing, mark read.
const Conversation = require('../models/conversationModel');
const Message = require('../models/messageModel');
const Block = require('../models/blockModel');
const presence = require('./presence');

const MAX_BODY = 5000;
// the reactions people can pick (like WhatsApp's quick reactions)
const REACTIONS = new Set(['👍', '❤️', '😂', '😮', '😢', '🙏']);
const FILE_URL_RE = /^\/uploads\/[\w.-]+$/; // only files WE stored - blocks javascript: links etc.

// very small per-socket rate limit: 20 events / 10 seconds
function makeLimiter(max = 20, windowMs = 10_000) {
  let count = 0;
  let reset = Date.now() + windowMs;
  return () => {
    if (Date.now() > reset) {
      count = 0;
      reset = Date.now() + windowMs;
    }
    return ++count <= max;
  };
}

module.exports = function registerMessageHandlers(io, socket) {
  const userId = socket.user.id;
  const allowed = makeLimiter();

  // wraps a handler: ack safety, rate limit, error handling
  const handle = (fn) => async (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      if (!allowed()) return reply({ ok: false, error: 'Slow down a little' });
      await socket.ready; // rooms are joined
      await fn(payload || {}, reply);
    } catch (err) {
      console.error('[socket]', err.message);
      reply({ ok: false, error: 'Something went wrong' });
    }
  };

  const inRoom = (conversationId) => socket.rooms.has(`conv:${conversationId}`);

  // ---- send ---------------------------------------------------------------
  socket.on(
    'message:send',
    handle(async ({ conversationId, body, attachment, replyToId }, reply) => {
      conversationId = Number(conversationId);
      if (!inRoom(conversationId)) return reply({ ok: false, error: 'Not a member of this chat' });

      // one-to-one chat with a blocked contact (either direction): nothing is sent
      const peer = await Block.directPeer(conversationId, userId);
      if (peer && (await Block.either(userId, peer))) {
        const iBlocked = await Block.isBlockedBy(userId, peer);
        return reply({
          ok: false,
          error: iBlocked ? 'You blocked this contact. Unblock to send messages.' : 'Message could not be sent',
        });
      }

      const text = typeof body === 'string' ? body.trim().slice(0, MAX_BODY) : '';
      let file = null;
      if (attachment) {
        if (!FILE_URL_RE.test(String(attachment.file_url)))
          return reply({ ok: false, error: 'Invalid attachment' });
        file = {
          file_url: attachment.file_url,
          file_name: String(attachment.file_name || 'file').slice(0, 200),
          mime_type: String(attachment.mime_type || '').slice(0, 100),
          size_bytes: Number.isInteger(attachment.size_bytes) ? attachment.size_bytes : null,
        };
      }
      if (!text && !file) return reply({ ok: false, error: 'Message is empty' });

      // replying: the quoted message must be in this same chat
      let replyTo = null;
      if (replyToId != null) {
        replyTo = Number(replyToId);
        if (!Number.isInteger(replyTo) || !(await Message.belongsTo(replyTo, conversationId)))
          return reply({ ok: false, error: 'You can only reply to a message in this chat' });
      }

      let message = await Message.create({
        conversationId,
        senderId: userId,
        body: text,
        attachment: file,
        replyToId: replyTo,
      });

      // members who are online right now have "received" it
      const memberIds = await Conversation.getMemberIds(conversationId);
      const online = memberIds.filter((id) => id !== userId && presence.isOnline(id));
      if (online.length) {
        await Message.markDelivered(message.id, online);
        message = await Message.getById(message.id);
      }

      io.to(`conv:${conversationId}`).emit('message:new', message);
      reply({ ok: true, message });
    })
  );

  // ---- edit / delete ------------------------------------------------------
  socket.on(
    'message:edit',
    handle(async ({ id, body }, reply) => {
      const text = typeof body === 'string' ? body.trim().slice(0, MAX_BODY) : '';
      if (!text) return reply({ ok: false, error: 'Message is empty' });
      const message = await Message.edit(Number(id), userId, text);
      if (!message) return reply({ ok: false, error: 'You cannot edit this message' });
      io.to(`conv:${message.conversation_id}`).emit('message:updated', message);
      reply({ ok: true });
    })
  );

  socket.on(
    'message:delete',
    handle(async ({ id }, reply) => {
      const message = await Message.softDelete(Number(id), userId);
      if (!message) return reply({ ok: false, error: 'You cannot delete this message' });
      io.to(`conv:${message.conversation_id}`).emit('message:updated', message);
      reply({ ok: true });
    })
  );

  // ---- reactions (emoji = null removes my reaction) -------------------------
  socket.on(
    'message:react',
    handle(async ({ id, emoji }, reply) => {
      id = Number(id);
      if (emoji != null && !REACTIONS.has(emoji)) return reply({ ok: false, error: 'Unknown reaction' });
      const conversationId = await Message.conversationOf(id);
      if (conversationId == null || !inRoom(conversationId))
        return reply({ ok: false, error: 'Message not found' });
      const result = await Message.setReaction(id, userId, emoji || null);
      if (!result) return reply({ ok: false, error: 'You cannot react to this message' });
      io.to(`conv:${conversationId}`).emit('message:reaction', {
        conversationId,
        messageId: id,
        reactions: result.reactions,
      });
      reply({ ok: true });
    })
  );

  // ---- typing indicator (never stored) ------------------------------------
  socket.on('typing', async ({ conversationId, isTyping } = {}) => {
    await socket.ready;
    conversationId = Number(conversationId);
    if (!inRoom(conversationId)) return;
    socket.to(`conv:${conversationId}`).emit('typing', {
      conversationId,
      userId,
      username: socket.user.username,
      isTyping: !!isTyping,
    });
  });

  // ---- user opened a chat -> mark as read, update sender ticks ------------
  socket.on(
    'conversation:read',
    handle(async ({ conversationId }, reply) => {
      conversationId = Number(conversationId);
      if (!inRoom(conversationId)) return reply({ ok: false });
      const changed = await Message.markConversationRead(conversationId, userId);
      if (changed.length) {
        const statuses = await Message.getStatuses(changed);
        io.to(`conv:${conversationId}`).emit('message:status', { conversationId, statuses });
      }
      reply({ ok: true });
    })
  );
};
