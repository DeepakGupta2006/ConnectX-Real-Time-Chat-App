// Group info: see the members, add people, remove people (admin) or leave the group.
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../hooks/useChat';
import Modal from './Modal';
import Avatar from './Avatar';
import ContactInfoModal from './ContactInfoModal';
import UserSearchList, { useUserSearch } from './UserSearchList';

export default function GroupInfoModal({ conversation: conv, onClose }) {
  const { user } = useAuth();
  const { addGroupMembers, removeGroupMember, isOnline } = useChat();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState([]); // people about to be added
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [profileId, setProfileId] = useState(null);
  const { users, loading } = useUserSearch(query);

  const isAdmin = conv.created_by === user.id;
  const memberIds = new Set(conv.members.map((m) => m.id));
  // do not offer people who are already in the group
  const candidates = users.filter((u) => !memberIds.has(u.id));

  const run = async (fn) => {
    setError('');
    setBusy(true);
    try {
      await fn();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const pick = (u) => {
    if (!selected.some((s) => s.id === u.id)) setSelected([...selected, u]);
    setQuery('');
  };

  const add = () =>
    run(async () => {
      await addGroupMembers(conv.id, selected.map((s) => s.id));
      setSelected([]);
    });

  const remove = (m) => {
    if (!window.confirm(`Remove ${m.username} from "${conv.name}"?`)) return;
    run(() => removeGroupMember(conv.id, m.id));
  };

  const leave = async () => {
    if (!window.confirm(`Leave "${conv.name}"? You will stop receiving its messages.`)) return;
    if (await run(() => removeGroupMember(conv.id, user.id))) onClose();
  };

  if (profileId)
    return <ContactInfoModal userId={profileId} conversationId={conv.id} onClose={() => setProfileId(null)} />;

  return (
    <Modal title={conv.name} onClose={onClose}>
      <div className="form">
        <div className="section-title">{conv.members.length} members</div>
        <ul className="list member-list">
          {conv.members.map((m) => (
            <li key={m.id} className="member-row">
              <button type="button" className="member-open" onClick={() => setProfileId(m.id)} title="View contact info">
              <Avatar name={m.username} url={m.avatar_url} size={38} online={isOnline(m.id)} />
              <span className="list-item-main">
                <span className="list-item-title">
                  {m.username}
                  {m.id === user.id && <span className="muted"> (you)</span>}
                </span>
                <span className="list-item-sub">{isOnline(m.id) ? 'online' : m.about || 'offline'}</span>
              </span>
              </button>
              {m.id === conv.created_by && <span className="tag">Admin</span>}
              {isAdmin && m.id !== user.id && (
                <button className="btn small danger-text" disabled={busy} onClick={() => remove(m)}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>

        <div className="section-title">Add people</div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by username…" />
        <div className="search-results">
          <UserSearchList users={candidates} loading={loading} query={query} onPick={pick} isOnline={isOnline} />
        </div>
        {selected.length > 0 && (
          <div className="chips">
            {selected.map((u) => (
              <span className="chip" key={u.id}>
                {u.username}
                <button type="button" onClick={() => setSelected(selected.filter((s) => s.id !== u.id))} aria-label={`Remove ${u.username}`}>×</button>
              </span>
            ))}
          </div>
        )}
        {selected.length > 0 && (
          <button className="btn primary" disabled={busy} onClick={add}>
            {busy ? 'Adding…' : `Add ${selected.length} ${selected.length === 1 ? 'person' : 'people'}`}
          </button>
        )}

        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="btn danger-text" disabled={busy} onClick={leave}>Leave group</button>
      </div>
    </Modal>
  );
}
