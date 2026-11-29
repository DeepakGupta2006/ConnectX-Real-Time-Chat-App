// Owner: Member 4 (Real-Time Developer)
// Tracks who is online. A user can have several sockets (tabs/devices) - they are
// only "offline" when the LAST one disconnects.
const sockets = new Map(); // userId -> Set<socketId>

exports.add = (userId, socketId) => {
  const set = sockets.get(userId) || new Set();
  const wasOffline = set.size === 0;
  set.add(socketId);
  sockets.set(userId, set);
  return wasOffline; // true => user just came online
};

exports.remove = (userId, socketId) => {
  const set = sockets.get(userId);
  if (!set) return false;
  set.delete(socketId);
  if (set.size === 0) {
    sockets.delete(userId);
    return true; // true => user just went offline
  }
  return false;
};

exports.isOnline = (userId) => sockets.has(userId);
exports.onlineIds = () => [...sockets.keys()];
