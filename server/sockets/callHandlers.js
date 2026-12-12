// Owner: Member 4 (Real-Time Developer)
// Voice / video calls. The server only RELAYS the WebRTC "signalling" messages (offer, answer,
// ICE candidates); the audio / video itself flows directly between the two browsers.
//
//   caller -> call:invite {toUserId, video}   callee <- call:incoming {from, video}
//   callee -> call:accept {toUserId}          caller <- call:accepted
//   either -> call:reject / call:end {toUserId}   other <- call:ended {reason}
//   either -> call:signal {toUserId, data}    other <- call:signal {fromUserId, data}
const Block = require('../models/blockModel');
const User = require('../models/userModel');
const presence = require('./presence');

// userId -> the person they are in a call / ringing with
const calls = new Map();

function end(io, a, b, reason) {
  if (calls.get(a) === b) calls.delete(a);
  if (calls.get(b) === a) calls.delete(b);
  io.to(`user:${a}`).emit('call:ended', { userId: b, reason });
  io.to(`user:${b}`).emit('call:ended', { userId: a, reason });
}

module.exports = function registerCallHandlers(io, socket) {
  const me = socket.user.id;
  const handle = (fn) => async (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      await socket.ready;
      await fn(payload || {}, reply);
    } catch (err) {
      console.error('[call]', err.message);
      reply({ ok: false, error: 'Something went wrong' });
    }
  };
  const target = (p) => Number(p.toUserId);

  socket.on(
    'call:invite',
    handle(async (p, reply) => {
      const to = target(p);
      if (!Number.isInteger(to) || to === me) return reply({ ok: false, error: 'Invalid user' });
      if (!(await Block.haveDirectChat(me, to))) return reply({ ok: false, error: 'You can only call your chats' });
      if (await Block.either(me, to)) return reply({ ok: false, error: 'Call not possible' });
      if (calls.has(me)) return reply({ ok: false, error: 'You are already in a call' });
      if (!presence.isOnline(to)) return reply({ ok: false, error: 'User is offline' });
      if (calls.has(to)) return reply({ ok: false, error: 'User is busy on another call' });

      const from = await User.getContact(me);
      calls.set(me, to);
      calls.set(to, me);
      io.to(`user:${to}`).emit('call:incoming', {
        from: { id: from.id, username: from.username, avatar_url: from.avatar_url },
        video: !!p.video,
      });
      reply({ ok: true });
    })
  );

  socket.on(
    'call:accept',
    handle(async (p, reply) => {
      const from = target(p);
      if (calls.get(me) !== from) return reply({ ok: false, error: 'Call is no longer available' });
      // other tabs of mine stop ringing
      socket.to(`user:${me}`).emit('call:handled', { userId: from });
      io.to(`user:${from}`).emit('call:accepted', { userId: me });
      reply({ ok: true });
    })
  );

  const finish = (reason) =>
    handle(async (p, reply) => {
      const other = target(p);
      if (calls.get(me) === other) end(io, me, other, reason);
      reply({ ok: true });
    });
  socket.on('call:reject', finish('declined'));
  socket.on('call:end', finish('ended'));

  socket.on(
    'call:signal',
    handle(async (p, reply) => {
      const other = target(p);
      if (calls.get(me) !== other) return reply({ ok: false });
      io.to(`user:${other}`).emit('call:signal', { fromUserId: me, data: p.data });
      reply({ ok: true });
    })
  );
};

// when the last tab of a user closes, hang up
module.exports.onOffline = (io, userId) => {
  const other = calls.get(userId);
  if (other) end(io, userId, other, 'ended');
};

// the person was blocked in the middle of a call
module.exports.hangup = (io, a, b) => {
  if (calls.get(a) === b) end(io, a, b, 'ended');
};
