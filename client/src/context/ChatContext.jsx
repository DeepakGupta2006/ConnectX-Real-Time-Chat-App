// Owner: Member 4 (Real-Time Developer)
//
// The brain of the chat UI. It owns the socket connection and ALL chat state, and
// exposes it through the useChat() hook so Member 1's components stay simple.
//
// useChat() gives you:
//   state:   connected, conversations, activeId, activeConversation, messages (by conv id),
//            hasMore (by conv id), typing (by conv id), onlineIds (Set), totalUnread
//   actions: selectConversation(id|null), loadOlder(id), sendMessage({body, attachment, replyToId}),
//            editMessage(id, body), deleteMessage(id), reactToMessage(id, emoji|null),
//            notifyTyping(), stopTyping(),
//            startDirect(userId), createGroup(name, memberIds),
//            addGroupMembers(conversationId, userIds), removeGroupMember(conversationId, userId)
//            (removing yourself = leaving the group)
//   helpers: isOnline(userId), lastSeenOf(userId, fallbackIso), enableNotifications(), notifPermission
import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { api } from '../services/api';
import { createSocket } from '../services/socket';

export const ChatContext = createContext(null);

const preview = (m) => ({
  id: m.id,
  body: m.deleted ? null : m.body,
  sender_id: m.sender_id,
  deleted: m.deleted,
  attachment_name: m.attachment?.file_name ?? null,
  created_at: m.created_at,
});

// merge two message lists: no duplicates, oldest -> newest
const merge = (a = [], b = []) => {
  const map = new Map();
  [...a, ...b].forEach((m) => map.set(m.id, m));
  return [...map.values()].sort((x, y) => x.id - y.id);
};

export function ChatProvider({ children }) {
  const { token, user } = useAuth();
  const userId = user?.id;

  const [connected, setConnected] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState({});
  const [hasMore, setHasMore] = useState({});
  const [typing, setTyping] = useState({});
  const [onlineIds, setOnlineIds] = useState(new Set());
  const [socket, setSocket] = useState(null); // exposed so the call system can use the same connection
  const [blockedIds, setBlockedIds] = useState(new Set()); // people I blocked
  const [lastSeen, setLastSeen] = useState({});
  const [notifPermission, setNotifPermission] = useState(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );

  const socketRef = useRef(null);
  const activeRef = useRef(null); // latest activeId for socket callbacks
  const loadedRef = useRef(new Set()); // conversations whose history was fetched
  const typingTimers = useRef({}); // auto-clear "typing…" if we miss the stop event
  const myTyping = useRef({ conv: null, timer: null });
  activeRef.current = activeId;

  // ---- loading data ----------------------------------------------------------
  const loadMessages = useCallback(async (conversationId, before) => {
    const data = await api.getMessages(conversationId, before);
    setMessages((prev) => ({ ...prev, [conversationId]: merge(prev[conversationId], data.messages) }));
    // when paging backwards, hasMore tells us if there is even older history
    if (before || !loadedRef.current.has(conversationId)) {
      setHasMore((prev) => ({ ...prev, [conversationId]: data.hasMore }));
    }
    loadedRef.current.add(conversationId);
  }, []);

  const refreshConversations = useCallback(async () => {
    const { conversations: list } = await api.listConversations();
    setConversations(list);
  }, []);

  // forget a conversation (I left it, or I was removed from it)
  const dropConversation = useCallback((conversationId) => {
    setConversations((prev) => prev.filter((c) => c.id !== conversationId));
    setMessages(({ [conversationId]: _gone, ...rest }) => rest);
    setHasMore(({ [conversationId]: _gone, ...rest }) => rest);
    loadedRef.current.delete(conversationId); // history is fetched again if I am re-added
    setActiveId((cur) => (cur === conversationId ? null : cur));
  }, []);

  // replace a conversation with a fresher copy (new member list / admin), keeping my local unread count
  const updateConversation = useCallback((conversation) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === conversation.id ? { ...conversation, unread: c.unread } : c))
    );
  }, []);

  // ---- socket lifecycle ------------------------------------------------------
  useEffect(() => {
    if (!token || !userId) return undefined;

    const socket = createSocket(token);
    socketRef.current = socket;
    setSocket(socket);
    let hasConnectedBefore = false;

    const showNotification = (msg) => {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const n = new Notification(msg.sender_name, {
        body: msg.body || `📎 ${msg.attachment?.file_name || 'Attachment'}`,
        tag: `conv-${msg.conversation_id}`,
      });
      n.onclick = () => {
        window.focus();
        setActiveId(msg.conversation_id);
        n.close();
      };
    };

    socket.on('connect', () => {
      setConnected(true);
      // after a reconnect, catch up on anything we missed while disconnected
      if (hasConnectedBefore) {
        refreshConversations().catch(() => {});
    api.blockedIds().then((r) => setBlockedIds(new Set(r.ids))).catch(() => {});
        if (activeRef.current) loadMessages(activeRef.current).catch(() => {});
      }
      hasConnectedBefore = true;
    });
    socket.on('disconnect', () => setConnected(false));

    // ---- presence
    socket.on('presence:list', (ids) => setOnlineIds(new Set(ids)));
    socket.on('presence:update', ({ userId: id, online, last_seen }) => {
      setOnlineIds((prev) => {
        const next = new Set(prev);
        if (online) next.add(id);
        else next.delete(id);
        return next;
      });
      if (!online && last_seen) setLastSeen((prev) => ({ ...prev, [id]: last_seen }));
    });

    // ---- new conversation created (by me or someone adding me)
    socket.on('conversation:new', (conversation) => {
      setConversations((prev) =>
        prev.some((c) => c.id === conversation.id) ? prev : [conversation, ...prev]
      );
    });

    // ---- group members changed (someone added / removed / left / new admin)
    socket.on('conversation:updated', updateConversation);
    socket.on('conversation:removed', ({ conversationId }) => dropConversation(conversationId));

    // ---- messages
    socket.on('message:new', (msg) => {
      const convId = msg.conversation_id;
      const mine = msg.sender_id === userId;
      const viewing = activeRef.current === convId && !document.hidden;

      setMessages((prev) => ({ ...prev, [convId]: merge(prev[convId], [msg]) }));

      setConversations((prev) => {
        const current = prev.find((c) => c.id === convId);
        if (!current) return prev; // 'conversation:new' will add it
        const updated = {
          ...current,
          last_message: preview(msg),
          unread: mine ? current.unread : viewing ? 0 : current.unread + 1,
        };
        return [updated, ...prev.filter((c) => c.id !== convId)]; // newest chat to the top
      });

      if (!mine) {
        // the sender stopped typing the moment their message arrived
        setTyping((prev) => {
          if (!prev[convId]?.[msg.sender_id]) return prev;
          const { [msg.sender_id]: _gone, ...rest } = prev[convId];
          return { ...prev, [convId]: rest };
        });
        if (viewing) socket.emit('conversation:read', { conversationId: convId });
        else showNotification(msg);
      }
    });

    socket.on('message:updated', (msg) => {
      setMessages((prev) =>
        prev[msg.conversation_id]
          ? { ...prev, [msg.conversation_id]: prev[msg.conversation_id].map((m) => (m.id === msg.id ? msg : m)) }
          : prev
      );
      setConversations((prev) =>
        prev.map((c) =>
          c.id === msg.conversation_id && c.last_message?.id === msg.id
            ? { ...c, last_message: preview(msg) }
            : c
        )
      );
    });

    // someone reacted to a message (or removed their reaction)
    socket.on('message:reaction', ({ conversationId, messageId, reactions }) => {
      setMessages((prev) =>
        prev[conversationId]
          ? {
              ...prev,
              [conversationId]: prev[conversationId].map((m) => (m.id === messageId ? { ...m, reactions } : m)),
            }
          : prev
      );
    });

    // delivery ticks: sent -> delivered -> read
    socket.on('message:status', ({ conversationId, statuses }) => {
      const byId = new Map(statuses.map((s) => [s.id, s.status]));
      setMessages((prev) =>
        prev[conversationId]
          ? {
              ...prev,
              [conversationId]: prev[conversationId].map((m) =>
                byId.has(m.id) ? { ...m, status: byId.get(m.id) } : m
              ),
            }
          : prev
      );
    });

    // ---- typing indicator
    socket.on('typing', ({ conversationId, userId: id, username, isTyping }) => {
      const key = `${conversationId}:${id}`;
      clearTimeout(typingTimers.current[key]);
      setTyping((prev) => {
        const conv = { ...(prev[conversationId] || {}) };
        if (isTyping) conv[id] = username;
        else delete conv[id];
        return { ...prev, [conversationId]: conv };
      });
      if (isTyping) {
        typingTimers.current[key] = setTimeout(() => {
          setTyping((prev) => {
            const conv = { ...(prev[conversationId] || {}) };
            delete conv[id];
            return { ...prev, [conversationId]: conv };
          });
        }, 4000);
      }
    });

    refreshConversations().catch(() => {});

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setSocket(null);
      Object.values(typingTimers.current).forEach(clearTimeout);
      typingTimers.current = {};
      loadedRef.current = new Set();
      setConnected(false);
      setConversations([]);
      setMessages({});
      setHasMore({});
      setTyping({});
      setOnlineIds(new Set());
      setBlockedIds(new Set());
      setActiveId(null);
    };
  }, [token, userId, refreshConversations, loadMessages, updateConversation, dropConversation]);

  // when the tab becomes visible again, the open chat counts as read
  useEffect(() => {
    const onVisible = () => {
      if (document.hidden || !activeRef.current) return;
      socketRef.current?.emit('conversation:read', { conversationId: activeRef.current });
      setConversations((prev) => prev.map((c) => (c.id === activeRef.current ? { ...c, unread: 0 } : c)));
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const totalUnread = conversations.reduce((sum, c) => sum + c.unread, 0);
  useEffect(() => {
    document.title = totalUnread ? `(${totalUnread}) ConnectX` : 'ConnectX';
  }, [totalUnread]);

  // ---- actions ---------------------------------------------------------------
  const emitWithAck = (event, payload) =>
    new Promise((resolve, reject) => {
      const socket = socketRef.current;
      if (!socket?.connected) return reject(new Error('You are offline. Reconnecting…'));
      socket.timeout(8000).emit(event, payload, (err, res) => {
        if (err) return reject(new Error('Server did not respond'));
        if (!res?.ok) return reject(new Error(res?.error || 'Failed'));
        resolve(res);
      });
    });

  const selectConversation = useCallback(
    async (id) => {
      setActiveId(id);
      if (id == null) return;
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
      socketRef.current?.emit('conversation:read', { conversationId: id });
      if (!loadedRef.current.has(id)) {
        try {
          await loadMessages(id);
        } catch {
          /* the UI just shows an empty chat; user can reopen it */
        }
      }
    },
    [loadMessages]
  );

  const loadOlder = useCallback(
    async (id) => {
      const first = messages[id]?.[0];
      if (first) await loadMessages(id, first.id);
    },
    [messages, loadMessages]
  );

  const sendMessage = useCallback(
    ({ body, attachment, replyToId }) =>
      emitWithAck('message:send', { conversationId: activeRef.current, body, attachment, replyToId }),
    []
  );
  const editMessage = useCallback((id, body) => emitWithAck('message:edit', { id, body }), []);
  const deleteMessage = useCallback((id) => emitWithAck('message:delete', { id }), []);
  const reactToMessage = useCallback((id, emoji) => emitWithAck('message:react', { id, emoji }), []);

  // Call on every keystroke: sends "typing" once, then "stopped" after 2s of silence.
  const stopTyping = useCallback(() => {
    const t = myTyping.current;
    clearTimeout(t.timer);
    if (t.conv != null) socketRef.current?.emit('typing', { conversationId: t.conv, isTyping: false });
    t.conv = null;
  }, []);

  const notifyTyping = useCallback(() => {
    const t = myTyping.current;
    const conv = activeRef.current;
    if (conv == null) return;
    if (t.conv !== conv) {
      stopTyping();
      t.conv = conv;
      socketRef.current?.emit('typing', { conversationId: conv, isTyping: true });
    }
    clearTimeout(t.timer);
    t.timer = setTimeout(stopTyping, 2000);
  }, [stopTyping]);

  const openConversation = useCallback(
    async (conversation) => {
      setConversations((prev) =>
        prev.some((c) => c.id === conversation.id) ? prev : [conversation, ...prev]
      );
      await selectConversation(conversation.id);
      return conversation;
    },
    [selectConversation]
  );

  const startDirect = useCallback(
    async (otherUserId) => openConversation((await api.createDirect(otherUserId)).conversation),
    [openConversation]
  );
  const createGroup = useCallback(
    async (name, memberIds) => openConversation((await api.createGroup(name, memberIds)).conversation),
    [openConversation]
  );

  const addGroupMembers = useCallback(
    async (conversationId, userIds) => {
      const { conversation } = await api.addGroupMembers(conversationId, userIds);
      if (conversation) updateConversation(conversation);
    },
    [updateConversation]
  );
  const removeGroupMember = useCallback(
    async (conversationId, memberId) => {
      const { conversation } = await api.removeGroupMember(conversationId, memberId);
      if (memberId === userId) dropConversation(conversationId); // I left
      else if (conversation) updateConversation(conversation);
    },
    [userId, updateConversation, dropConversation]
  );

  const enableNotifications = useCallback(async () => {
    if (typeof Notification === 'undefined') return;
    setNotifPermission(await Notification.requestPermission());
  }, []);

  const blockUser = useCallback(async (id) => {
    await api.blockUser(id);
    setBlockedIds((s) => new Set(s).add(id));
  }, []);
  const unblockUser = useCallback(async (id) => {
    await api.unblockUser(id);
    setBlockedIds((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
  }, []);

  const isOnline = useCallback((id) => onlineIds.has(id), [onlineIds]);
  const lastSeenOf = useCallback((id, fallback) => lastSeen[id] || fallback, [lastSeen]);

  const value = {
    connected,
    conversations,
    activeId,
    activeConversation: conversations.find((c) => c.id === activeId) || null,
    messages,
    hasMore,
    typing,
    onlineIds,
    totalUnread,
    notifPermission,
    selectConversation,
    loadOlder,
    sendMessage,
    editMessage,
    deleteMessage,
    reactToMessage,
    notifyTyping,
    stopTyping,
    startDirect,
    createGroup,
    addGroupMembers,
    removeGroupMember,
    enableNotifications,
    isOnline,
    lastSeenOf,
    blockedIds,
    blockUser,
    unblockUser,
    socket,
  };

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}
