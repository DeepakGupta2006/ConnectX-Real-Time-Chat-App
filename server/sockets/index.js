// Owner: Member 4 (Real-Time Developer)
// Socket.IO entry: authentication, rooms, online/offline presence.
//
// Rooms:  user:<id>  - everything meant for one person (all their tabs)
//         conv:<id>  - everyone in one conversation
const Conversation = require('../models/conversationModel');
const Message = require('../models/messageModel');
const User = require('../models/userModel');
const { verify } = require('../utils/token');
const presence = require('./presence');
const registerMessageHandlers = require('./messageHandlers');
const registerCallHandlers = require('./callHandlers');

// Called by the REST API after a new chat/group is created so the members'
// already-open sockets join the room and get the chat in their sidebar instantly.
async function addToConversation(io, conversationId, memberIds) {
  if (!io) return;
  for (const id of memberIds) {
    io.in(`user:${id}`).socketsJoin(`conv:${conversationId}`);
    const conversation = await Conversation.getForUser(conversationId, id);
    io.to(`user:${id}`).emit('conversation:new', conversation);
  }
}

// Called by the REST API after members were added to / removed from a group.
// - added members: their open sockets join the room and the group appears in their sidebar
// - removed members: their sockets leave the room (so they can no longer send or receive)
//   and the group disappears from their sidebar
// - everyone else gets the fresh member list
async function membersChanged(io, conversationId, { added = [], removed = [] }) {
  if (!io) return;
  for (const id of removed) {
    io.in(`user:${id}`).socketsLeave(`conv:${conversationId}`);
    io.to(`user:${id}`).emit('conversation:removed', { conversationId });
  }
  for (const id of added) io.in(`user:${id}`).socketsJoin(`conv:${conversationId}`);

  const memberIds = await Conversation.getMemberIds(conversationId);
  for (const id of memberIds) {
    const conversation = await Conversation.getForUser(conversationId, id);
    io.to(`user:${id}`).emit(added.includes(id) ? 'conversation:new' : 'conversation:updated', conversation);
  }
}

function initSockets(io) {
  // Verify the JWT once, when the connection is opened.
  io.use((socket, next) => {
    try {
      const payload = verify(socket.handshake.auth?.token);
      socket.user = { id: payload.id, username: payload.username };
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  // Joins rooms, announces presence and marks offline messages as delivered.
  async function setup(socket) {
    const userId = socket.user.id;
    const cameOnline = presence.add(userId, socket.id); // sync, before any await
    socket.join(`user:${userId}`);

    const convIds = await Conversation.getIdsForUser(userId);
    convIds.forEach((id) => socket.join(`conv:${id}`));

    socket.emit('presence:list', presence.onlineIds());
    if (cameOnline) io.emit('presence:update', { userId, online: true });

    // messages that arrived while this user was offline are now delivered
    const delivered = await Message.markAllDeliveredFor(userId);
    const byConv = new Map();
    for (const row of delivered) {
      if (!byConv.has(row.conversation_id)) byConv.set(row.conversation_id, []);
      byConv.get(row.conversation_id).push(row.id);
    }
    for (const [conversationId, ids] of byConv) {
      const statuses = await Message.getStatuses(ids);
      io.to(`conv:${conversationId}`).emit('message:status', { conversationId, statuses });
    }
  }

  io.on('connection', (socket) => {
    const userId = socket.user.id;

    // Handlers are registered immediately; each one first waits for `socket.ready`,
    // so an event sent right after connecting is never lost or run before rooms exist.
    socket.ready = setup(socket).catch((err) => console.error('[socket connect]', err.message));
    registerMessageHandlers(io, socket);
    registerCallHandlers(io, socket);

    socket.on('disconnect', async () => {
      if (!presence.remove(userId, socket.id)) return; // still online in another tab
      registerCallHandlers.onOffline(io, userId);
      try {
        const lastSeen = await User.touchLastSeen(userId);
        io.emit('presence:update', { userId, online: false, last_seen: lastSeen });
      } catch (err) {
        console.error('[socket disconnect]', err.message);
      }
    });
  });
}

module.exports = initSockets;
module.exports.addToConversation = addToConversation;
module.exports.membersChanged = membersChanged;
