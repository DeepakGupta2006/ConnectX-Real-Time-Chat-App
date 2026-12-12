// Owner: Member 1 (Frontend Developer)
// WhatsApp-style "Contact info": big photo (tap to enlarge), name, About, online / last seen,
// member-since date and the photos & files you share with this person / group.
import { useEffect, useState } from 'react';
import Modal from './Modal';
import Avatar from './Avatar';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../hooks/useChat';
import { api, fileUrl } from '../services/api';
import { useCall } from '../context/CallContext';
import { formatLastSeen, formatSize } from '../utils/format';

const isImage = (f) => (f.mime_type || '').startsWith('image/');

export default function ContactInfoModal({ userId, conversationId, onClose }) {
  const { user: me } = useAuth();
  const { isOnline, lastSeenOf, startDirect, selectConversation, blockedIds, blockUser, unblockUser } = useChat();
  const { startCall } = useCall();
  const [person, setPerson] = useState(null);
  const [media, setMedia] = useState([]);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(null); // image url shown full screen

  useEffect(() => {
    let alive = true;
    api.getUser(userId).then((r) => alive && setPerson(r.user)).catch((e) => alive && setError(e.message));
    if (conversationId)
      api.conversationMedia(conversationId).then((r) => alive && setMedia(r.media)).catch(() => {});
    return () => { alive = false; };
  }, [userId, conversationId]);

  useEffect(() => {
    if (!zoom) return undefined;
    const onKey = (e) => e.key === 'Escape' && (e.stopPropagation(), setZoom(null));
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [zoom]);

  const isMe = userId === me.id;
  const online = isOnline(userId);
  const photos = media.filter(isImage);
  const files = media.filter((f) => !isImage(f));

  const message = async () => {
    try {
      const conv = await startDirect(userId);
      if (conv?.id) selectConversation(conv.id);
      onClose();
    } catch (e) {
      setError(e.message);
    }
  };

  const blocked = blockedIds.has(userId);
  const toggleBlock = async () => {
    try {
      if (blocked) await unblockUser(userId);
      else if (window.confirm(`Block ${person.username}? They won't be able to message or call you. You can unblock any time.`))
        await blockUser(userId);
    } catch (e) {
      setError(e.message);
    }
  };
  const call = (video) => {
    onClose();
    startCall({ id: person.id, username: person.username, avatar_url: person.avatar_url }, video);
  };

  return (
    <Modal title="Contact info" onClose={onClose}>
      {error && <div className="form-error" role="alert">{error}</div>}
      {!person && !error && <p className="muted">Loading…</p>}
      {person && (
        <div className="contact">
          <button
            type="button"
            className="contact-photo"
            disabled={!person.avatar_url}
            onClick={() => setZoom(fileUrl(person.avatar_url))}
            title={person.avatar_url ? 'Click to enlarge' : ''}
          >
            <Avatar name={person.username} url={person.avatar_url} size={128} />
          </button>
          <h3 className="contact-name">{person.username}{isMe && <span className="muted"> (you)</span>}</h3>
          <div className={`contact-status ${online ? 'on' : ''}`}>
            {online ? 'online' : formatLastSeen(lastSeenOf(userId, person.last_seen))}
          </div>

          {!isMe && (
            <div className="contact-actions">
              <button className="btn" disabled={blocked} onClick={() => call(false)}>📞 Voice</button>
              <button className="btn" disabled={blocked} onClick={() => call(true)}>🎥 Video</button>
            </div>
          )}

          <div className="contact-card">
            <div className="section-title">About</div>
            <p className="contact-about">{person.about}</p>
          </div>
          <div className="contact-card">
            <div className="section-title">Member since</div>
            <p>{new Date(person.created_at).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}</p>
          </div>

          {conversationId && (
            <div className="contact-card">
              <div className="section-title">Shared photos &amp; files ({media.length})</div>
              {media.length === 0 && <p className="muted">Nothing shared yet.</p>}
              {photos.length > 0 && (
                <div className="media-grid">
                  {photos.map((f) => (
                    <button key={f.file_url} type="button" onClick={() => setZoom(fileUrl(f.file_url))}>
                      <img src={fileUrl(f.file_url)} alt={f.file_name || 'photo'} loading="lazy" />
                    </button>
                  ))}
                </div>
              )}
              {files.length > 0 && (
                <ul className="media-files">
                  {files.map((f) => (
                    <li key={f.file_url}>
                      <a href={fileUrl(f.file_url)} target="_blank" rel="noreferrer">📎 {f.file_name || 'file'}</a>
                      <span className="muted"> {formatSize(f.size_bytes)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {!isMe && (
            <button className="btn danger-text" onClick={toggleBlock}>
              {blocked ? `Unblock ${person.username}` : `🚫 Block ${person.username}`}
            </button>
          )}
          {!isMe && !conversationId && (
            <button className="btn primary" onClick={message}>Send message</button>
          )}
        </div>
      )}
      {zoom && (
        <div className="lightbox" onClick={() => setZoom(null)} role="dialog" aria-label="Photo">
          <button className="icon-btn lightbox-close" onClick={() => setZoom(null)} aria-label="Close photo">✕</button>
          <img src={zoom} alt="Enlarged" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </Modal>
  );
}
