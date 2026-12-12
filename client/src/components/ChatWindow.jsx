// Owner: Member 1 (Frontend Developer)  -  feature/chat-ui
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../hooks/useChat';
import { formatDay, formatLastSeen, isSameDay } from '../utils/format';
import Avatar from './Avatar';
import MessageBubble from './MessageBubble';
import MessageInput from './MessageInput';
import GroupInfoModal from './GroupInfoModal';
import ContactInfoModal from './ContactInfoModal';
import { useCall } from '../context/CallContext';

export default function ChatWindow() {
  const { user } = useAuth();
  const {
    activeId, activeConversation: conv, messages, hasMore, typing,
    selectConversation, loadOlder, editMessage, deleteMessage, reactToMessage, isOnline, lastSeenOf, blockedIds, unblockUser,
  } = useChat();
  const { startCall } = useCall();

  const scrollRef = useRef(null);
  const stickToBottom = useRef(true);
  const heightBeforeOlder = useRef(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [contactId, setContactId] = useState(null); // whose contact info is open
  const [replyTo, setReplyTo] = useState(null); // the message being answered (shown above the composer)

  useEffect(() => setReplyTo(null), [activeId]); // a different chat was opened

  // scroll to the original message when its quote is clicked, and flash it
  const jumpTo = (id) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1400);
  };

  const list = (activeId != null && messages[activeId]) || [];
  const lastId = list.at(-1)?.id;

  // Scroll handling: jump to bottom on a new message (if the user was already at the
  // bottom or sent it), and keep the position when older messages are prepended.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (heightBeforeOlder.current != null) {
      el.scrollTop = el.scrollHeight - heightBeforeOlder.current;
      heightBeforeOlder.current = null;
    } else if (stickToBottom.current || list.at(-1)?.sender_id === user.id) {
      el.scrollTop = el.scrollHeight;
    }
  }, [lastId, list.length, user.id]);

  useLayoutEffect(() => {
    stickToBottom.current = true; // opening a chat always starts at the bottom
  }, [activeId]);

  if (activeId == null || !conv) {
    return (
      <main className="chat empty-chat">
        <div className="logo-badge big">X</div>
        <h2>ConnectX</h2>
        <p className="muted">Select a chat, or search for a user to start a conversation.</p>
      </main>
    );
  }

  const typers = Object.values(typing[activeId] || {});
  let subtitle;
  if (typers.length) {
    subtitle = <span className="typing-text">{conv.is_group ? `${typers.join(', ')} typing…` : 'typing…'}</span>;
  } else if (conv.is_group) {
    const online = conv.members.filter((m) => isOnline(m.id)).length;
    subtitle = `${conv.members.length} members · ${online} online`;
  } else if (isOnline(conv.other_user_id)) {
    subtitle = <span className="accent">online</span>;
  } else {
    const other = conv.members.find((m) => m.id === conv.other_user_id);
    subtitle = formatLastSeen(lastSeenOf(conv.other_user_id, other?.last_seen));
  }

  const onScroll = (e) => {
    const el = e.currentTarget;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  const showOlder = async () => {
    heightBeforeOlder.current = scrollRef.current.scrollHeight;
    setLoadingOlder(true);
    try {
      await loadOlder(activeId);
    } finally {
      setLoadingOlder(false);
    }
  };

  const iBlocked = !conv.is_group && blockedIds.has(conv.other_user_id);
  const peer = conv.members.find((m) => m.id === conv.other_user_id) || { id: conv.other_user_id, username: conv.name, avatar_url: conv.avatar_url };

  return (
    <main className="chat">
      <header className="chat-head">
        <button className="icon-btn back" onClick={() => selectConversation(null)} aria-label="Back to chats">←</button>
        <button
          type="button"
          className="chat-head-click"
          onClick={() => (conv.is_group ? setShowInfo(true) : setContactId(conv.other_user_id))}
          title={conv.is_group ? 'Group info' : 'View contact info'}
        >
          <Avatar name={conv.name} url={conv.avatar_url} size={42} online={conv.is_group ? undefined : isOnline(conv.other_user_id)} />
          <div className="chat-head-text">
            <strong>{conv.name}</strong>
            <small className="muted">{subtitle}</small>
          </div>
        </button>
        {!conv.is_group && (
          <div className="head-call">
            <button className="icon-btn" disabled={iBlocked} onClick={() => startCall(peer, false)} title="Voice call" aria-label="Voice call">📞</button>
            <button className="icon-btn" disabled={iBlocked} onClick={() => startCall(peer, true)} title="Video call" aria-label="Video call">🎥</button>
          </div>
        )}
        {conv.is_group && (
          <button className="btn small head-action" onClick={() => setShowInfo(true)} title="Members, add or remove people">
            👥 Members
          </button>
        )}
      </header>
      {contactId && <ContactInfoModal userId={contactId} conversationId={conv.id} onClose={() => setContactId(null)} />}
      {showInfo && conv.is_group && <GroupInfoModal conversation={conv} onClose={() => setShowInfo(false)} />}

      <div className="messages" ref={scrollRef} onScroll={onScroll}>
        {hasMore[activeId] && (
          <button className="btn small load-older" onClick={showOlder} disabled={loadingOlder}>
            {loadingOlder ? 'Loading…' : 'Load older messages'}
          </button>
        )}
        {list.length === 0 && <div className="empty-hint">No messages yet. Say hi! 👋</div>}
        {list.map((m, i) => (
          <Fragment key={m.id}>
            {(i === 0 || !isSameDay(list[i - 1].created_at, m.created_at)) && (
              <div className="day-sep"><span>{formatDay(m.created_at)}</span></div>
            )}
            <MessageBubble
              msg={m}
              mine={m.sender_id === user.id}
              myId={user.id}
              showSender={conv.is_group && list[i - 1]?.sender_id !== m.sender_id}
              onEdit={editMessage}
              onDelete={deleteMessage}
              onReply={setReplyTo}
              onReact={reactToMessage}
              onJump={jumpTo}
              onOpenProfile={setContactId}
            />
          </Fragment>
        ))}
      </div>

      {iBlocked ? (
        <div className="blocked-bar">
          <span>You blocked this contact.</span>
          <button className="btn small" onClick={() => unblockUser(conv.other_user_id).catch((e) => window.alert(e.message))}>Unblock</button>
        </div>
      ) : (
        <MessageInput conversationId={activeId} replyTo={replyTo} onCancelReply={() => setReplyTo(null)} />
      )}
    </main>
  );
}
