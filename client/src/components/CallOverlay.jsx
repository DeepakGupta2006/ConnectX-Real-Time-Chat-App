// Owner: Member 1 (Frontend Developer)
// Full-screen call window: ringing, incoming (accept / decline), and the running call.
import { useEffect, useRef, useState } from 'react';
import Avatar from './Avatar';
import { useCall } from '../context/CallContext';

function Stream({ stream, muted, className }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream || null;
  }, [stream]);
  return <video ref={ref} className={className} autoPlay playsInline muted={muted} />;
}

// The sound of the other person. A separate <audio> element is the most reliable way to hear them;
// if the browser blocks autoplay we show a "Tap to enable sound" button.
function RemoteAudio({ stream }) {
  const ref = useRef(null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream || null;
    if (stream) el.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
  }, [stream]);
  return (
    <>
      <audio ref={ref} autoPlay />
      {blocked && (
        <button className="call-sound" onClick={() => ref.current?.play().then(() => setBlocked(false))}>
          🔊 Tap to enable sound
        </button>
      )}
    </>
  );
}

function Timer({ since }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return <>{String(Math.floor(s / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}</>;
}

export default function CallOverlay() {
  const { call, localStream, remoteStream, toast, acceptCall, rejectCall, endCall, toggleMute, toggleCamera } = useCall();

  return (
    <>
      {toast && <div className="call-toast" role="status">{toast}</div>}
      {call && (
        <div className={`call-screen ${call.video ? 'video' : 'voice'}`} role="dialog" aria-label="Call">
          {/* remote picture / audio (always rendered so voice calls play sound too) */}
          <RemoteAudio stream={remoteStream} />
          <Stream stream={remoteStream} muted className={`call-remote ${call.video && call.status === 'active' ? '' : 'hidden'}`} />

          {!(call.video && call.status === 'active') && (
            <div className="call-center">
              <div className={`call-avatar ${call.status === 'calling' || call.status === 'incoming' ? 'ringing' : ''}`}>
                <Avatar name={call.peer.username} url={call.peer.avatar_url} size={132} />
              </div>
              <h2>{call.peer.username}</h2>
              <p className="muted">
                {call.status === 'incoming' && `Incoming ${call.video ? 'video' : 'voice'} call…`}
                {call.status === 'calling' && 'Ringing…'}
                {call.status === 'connecting' && 'Connecting…'}
                {call.status === 'active' && <Timer since={call.startedAt} />}
              </p>
            </div>
          )}

          {call.video && call.status === 'active' && (
            <div className="call-top">
              <strong>{call.peer.username}</strong> <span><Timer since={call.startedAt} /></span>
            </div>
          )}

          {call.video && localStream && !call.camOff && <Stream stream={localStream} muted className="call-local" />}

          <div className="call-controls">
            {call.status === 'incoming' ? (
              <>
                <button className="call-btn decline" onClick={rejectCall} aria-label="Decline">📵<span>Decline</span></button>
                <button className="call-btn accept" onClick={acceptCall} aria-label="Accept">{call.video ? '🎥' : '📞'}<span>Accept</span></button>
              </>
            ) : (
              <>
                <button className={`call-btn ${call.muted ? 'off' : ''}`} onClick={toggleMute} aria-label="Mute">
                  {call.muted ? '🔇' : '🎤'}<span>{call.muted ? 'Unmute' : 'Mute'}</span>
                </button>
                {call.video && (
                  <button className={`call-btn ${call.camOff ? 'off' : ''}`} onClick={toggleCamera} aria-label="Camera">
                    {call.camOff ? '🚫' : '📷'}<span>{call.camOff ? 'Camera on' : 'Camera off'}</span>
                  </button>
                )}
                <button className="call-btn decline" onClick={endCall} aria-label="End call">📞<span>{call.status === 'calling' ? 'Cancel' : 'End'}</span></button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
