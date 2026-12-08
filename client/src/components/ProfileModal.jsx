// Owner: Member 1 (Frontend Developer)
import { useRef, useState } from 'react';
import Modal from './Modal';
import Avatar from './Avatar';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

const IMAGE_TYPES = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];

function PasswordSection() {
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState({ ok: false, text: '' });
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setMsg({ ok: false, text: '' });
    setBusy(true);
    try {
      await api.changePassword(cur, next);
      setCur('');
      setNext('');
      setMsg({ ok: true, text: 'Password changed ✔' });
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    }
    setBusy(false);
  };

  if (!open)
    return (
      <div className="form">
        <button type="button" className="btn ghost" onClick={() => setOpen(true)}>🔒 Change password</button>
      </div>
    );
  return (
    <form onSubmit={submit} className="form">
      <div className="section-title">Change password</div>
      <label>
        Current password
        <input type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" required />
      </label>
      <label>
        New password (min 8 characters)
        <input type="password" value={next} onChange={(e) => setNext(e.target.value)} minLength={8} autoComplete="new-password" required />
      </label>
      {msg.text && <div className={msg.ok ? 'form-ok' : 'form-error'} role="alert">{msg.text}</div>}
      <button className="btn" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
    </form>
  );
}

export default function ProfileModal({ onClose }) {
  const { user, updateProfile } = useAuth();
  const [username, setUsername] = useState(user.username);
  const [about, setAbout] = useState(user.about || '');
  const [avatar, setAvatar] = useState(user.avatar_url);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  const pickAvatar = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!IMAGE_TYPES.some((ext) => file.name.toLowerCase().endsWith(ext)))
      return setError('Please choose an image (jpg, png, gif or webp)');
    setError('');
    try {
      setAvatar((await api.upload(file)).file_url);
    } catch (err) {
      setError(err.message);
    }
  };

  const save = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await updateProfile({ username: username.trim(), about: about.trim() || undefined, avatar_url: avatar || null });
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal title="Your profile" onClose={onClose}>
      <form onSubmit={save} className="form">
        <div className="profile-avatar">
          <Avatar name={username || user.username} url={avatar} size={88} />
          <div className="profile-avatar-actions">
            <button type="button" className="btn" onClick={() => fileRef.current.click()}>Change photo</button>
            {avatar && <button type="button" className="btn ghost" onClick={() => setAvatar(null)}>Remove</button>}
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickAvatar} />
          </div>
        </div>
        <label>
          Username
          <input value={username} onChange={(e) => setUsername(e.target.value)} minLength={3} maxLength={30} required />
        </label>
        <label>
          About
          <input value={about} onChange={(e) => setAbout(e.target.value)} maxLength={140} placeholder="Hey there! I am using ConnectX" />
          <small className="muted">{about.length}/140</small>
        </label>
        <label>
          Email
          <input value={user.email} disabled />
        </label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
      <PasswordSection />
    </Modal>
  );
}
