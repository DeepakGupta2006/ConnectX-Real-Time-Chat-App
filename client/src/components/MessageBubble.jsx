// Owner: Member 1 (Frontend Developer)  -  feature/chat-ui
import { useEffect, useRef, useState } from 'react';
import { fileUrl } from '../services/api';
import { formatSize, formatTime } from '../utils/format';

function Ticks({ status }) {
  // sent ✓   delivered ✓✓ (grey)   read ✓✓ (blue)
  const label = { sent: 'Sent', delivered: 'Delivered', read: 'Read' }[status] || 'Sent';
  return (
    <span className={`ticks ${status === 'read' ? 'read' : ''}`} title={label} aria-label={label}>
      {status === 'sent' ? '✓' : '✓✓'}
    </span>
  );
}

// the reactions people can pick (the server accepts exactly these)
const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

function Attachment({ file }) {
  const url = fileUrl(file.file_url);
  const [broken, setBroken] = useState(false);
  if (file.mime_type?.startsWith('image/')) {
    // older pictures may no longer exist on the server - show a note instead of a broken image
    if (broken) return <div className="attach-missing">🖼️ Image is no longer available</div>;
    return (
      <a href={url} target="_blank" rel="noreferrer noopener">
        <img className="attach-img" src={url} alt={file.file_name} loading="lazy" onError={() => setBroken(true)} />
      </a>
    );
  }
  return (
    <a className="attach-file" href={url} download={file.file_name} target="_blank" rel="noreferrer noopener">
      <span className="attach-icon">📄</span>
      <span className="attach-meta">
        <strong>{file.file_name}</strong>
        <small>{formatSize(file.size_bytes)} · Download</small>
      </span>
    </a>
  );
}

export default function MessageBubble({ msg, mine, myId, showSender, onEdit, onDelete, onReply, onReact, onJump, onOpenProfile }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false); // emoji reaction picker open
  const rowRef = useRef(null);

  // close the picker when clicking anywhere else
  useEffect(() => {
    if (!picking) return undefined;
    const close = (e) => {
      if (!rowRef.current?.contains(e.target)) setPicking(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [picking]);

  const myReaction = (msg.reactions || []).find((r) => r.user_id === myId)?.emoji;
  // [{ emoji, count }] in the order people reacted
  const grouped = [];
  for (const r of msg.reactions || []) {
    const g = grouped.find((x) => x.emoji === r.emoji);
    if (g) g.count += 1;
    else grouped.push({ emoji: r.emoji, count: 1 });
  }

  const react = async (emoji) => {
    setPicking(false);
    try {
      await onReact(msg.id, myReaction === emoji ? null : emoji); // tapping my own reaction removes it
    } catch (err) {
      window.alert(err.message);
    }
  };

  const startEdit = () => {
    setDraft(msg.body || '');
    setError('');
    setEditing(true);
  };

  const saveEdit = async () => {
    const text = draft.trim();
    if (!text || text === msg.body) return setEditing(false);
    try {
      await onEdit(msg.id, text);
      setEditing(false);
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async () => {
    if (window.confirm('Delete this message for everyone?')) {
      try {
        await onDelete(msg.id);
      } catch (err) {
        window.alert(err.message);
      }
    }
  };

  return (
    <div className={`msg-row ${mine ? 'mine' : 'theirs'}`} id={`msg-${msg.id}`} ref={rowRef}>
      <div className={`bubble ${msg.deleted ? 'deleted' : ''}`}>
        {showSender && !mine && <button type="button" className="sender sender-link" onClick={() => onOpenProfile?.(msg.sender_id)}>{msg.sender_name}</button>}

        {msg.deleted ? (
          <em>🚫 This message was deleted</em>
        ) : (
          <>
            {msg.reply && (
              <button type="button" className="reply-quote" onClick={() => onJump?.(msg.reply.id)} title="Go to the original message">
                <strong>{msg.reply.sender_name}</strong>
                <span>
                  {msg.reply.deleted ? '🚫 Message was deleted' : msg.reply.body || `📎 ${msg.reply.attachment_name || 'Attachment'}`}
                </span>
              </button>
            )}
            {msg.attachment && <Attachment file={msg.attachment} />}
            {editing ? (
              <div className="edit-box">
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(); }
                    if (e.key === 'Escape') setEditing(false);
                  }}
                  rows={2}
                  autoFocus
                />
                {error && <small className="form-error">{error}</small>}
                <div className="edit-actions">
                  <button className="btn small" onClick={() => setEditing(false)}>Cancel</button>
                  <button className="btn small primary" onClick={saveEdit}>Save</button>
                </div>
              </div>
            ) : (
              msg.body && <div className="text">{msg.body}</div>
            )}
          </>
        )}

        {grouped.length > 0 && !msg.deleted && (
          <div className="reactions">
            {grouped.map((g) => (
              <button
                key={g.emoji}
                type="button"
                className={`reaction-chip ${g.emoji === myReaction ? 'mine' : ''}`}
                onClick={() => react(g.emoji)}
                title={g.emoji === myReaction ? 'Tap to remove your reaction' : 'React with ' + g.emoji}
              >
                {g.emoji} {g.count > 1 && <small>{g.count}</small>}
              </button>
            ))}
          </div>
        )}

        <div className="meta">
          {msg.edited_at && !msg.deleted && <span>edited</span>}
          <span>{formatTime(msg.created_at)}</span>
          {mine && !msg.deleted && <Ticks status={msg.status} />}
        </div>

        {!msg.deleted && !editing && (
          <div className="msg-actions">
            <button onClick={() => onReply(msg)} title="Reply" aria-label="Reply to message">↩️</button>
            <button onClick={() => setPicking((p) => !p)} title="React" aria-label="React to message">😊</button>
            {mine && msg.body && <button onClick={startEdit} title="Edit" aria-label="Edit message">✏️</button>}
            {mine && <button onClick={remove} title="Delete" aria-label="Delete message">🗑️</button>}
          </div>
        )}
        {picking && (
          <div className="react-picker">
            {QUICK_REACTIONS.map((em) => (
              <button key={em} type="button" className={em === myReaction ? 'on' : ''} onClick={() => react(em)}>
                {em}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
