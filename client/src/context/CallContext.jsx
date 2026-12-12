// Owner: Member 4 (Real-Time Developer)
//
// Voice & video calls (WebRTC). The server only relays the signalling messages over the existing
// Socket.IO connection; audio / video travels directly between the two browsers.
//
// useCall() gives you:
//   call: null | { peer:{id,username,avatar_url}, video, status, incoming, muted, camOff, startedAt, note }
//         status = 'calling' (ringing the other side) | 'incoming' | 'connecting' | 'active'
//   localStream, remoteStream
//   startCall(peer, video), acceptCall(), rejectCall(), endCall(), toggleMute(), toggleCamera()
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useChat } from '../hooks/useChat';

const CallContext = createContext(null);
export const useCall = () => useContext(CallContext);

// STUN lets two browsers find each other. For people behind strict networks add a TURN server
// with VITE_TURN_URL / VITE_TURN_USER / VITE_TURN_PASS (see README).
const ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ...(import.meta.env.VITE_TURN_URL
    ? [{
        urls: import.meta.env.VITE_TURN_URL.split(','),
        username: import.meta.env.VITE_TURN_USER,
        credential: import.meta.env.VITE_TURN_PASS,
      }]
    : []),
];
const RING_TIMEOUT = 45_000;

function mediaError(err, video) {
  if (err?.name === 'NotAllowedError') return `Please allow the microphone${video ? ' and camera' : ''} in your browser`;
  if (err?.name === 'NotFoundError') return `No microphone${video ? ' or camera' : ''} found`;
  if (!window.isSecureContext) return 'Calls need a secure (https) page';
  return 'Could not start the call';
}

export function CallProvider({ children }) {
  const { socket } = useChat();
  const [call, setCall] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [toast, setToast] = useState('');

  const pcRef = useRef(null);
  const localRef = useRef(null);
  const callRef = useRef(null); // latest call for socket callbacks
  const pendingIce = useRef([]);
  const ringTimer = useRef(null);
  const connTimer = useRef(null);
  callRef.current = call;

  const notify = useCallback((text) => {
    setToast(text);
    setTimeout(() => setToast((t) => (t === text ? '' : t)), 6000);
  }, []);

  // stop camera / mic and close the connection
  const cleanup = useCallback(() => {
    clearTimeout(ringTimer.current);
    clearTimeout(connTimer.current);
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    if (pcRef.current) {
      pcRef.current.ontrack = null;
      pcRef.current.onicecandidate = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    pendingIce.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setCall(null);
  }, []);

  const getMedia = useCallback(async (video) => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: video ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false,
    });
    localRef.current = stream;
    setLocalStream(stream);
    return stream;
  }, []);

  const send = useCallback((event, payload) => socket?.emit(event, payload), [socket]);

  const makePeer = useCallback(
    (peerId) => {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      localRef.current?.getTracks().forEach((t) => pc.addTrack(t, localRef.current));
      pc.onicecandidate = (e) => e.candidate && send('call:signal', { toUserId: peerId, data: { candidate: e.candidate } });
      pc.ontrack = (e) => setRemoteStream(e.streams[0]);
      // if the two sides cannot reach each other (strict network, no TURN) tell the user clearly
      clearTimeout(connTimer.current);
      connTimer.current = setTimeout(() => {
        if (pcRef.current === pc && callRef.current?.status !== 'active') {
          send('call:end', { toUserId: peerId });
          cleanup();
          notify('Could not connect. Your network may block calls (a TURN server is needed).');
        }
      }, 25_000);
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') clearTimeout(connTimer.current);
        if (pc.connectionState === 'connected')
          setCall((c) => (c && c.status !== 'active' ? { ...c, status: 'active', startedAt: Date.now() } : c));
        if (pc.connectionState === 'failed') {
          notify('Connection lost');
          send('call:end', { toUserId: peerId });
          cleanup();
        }
      };
      pcRef.current = pc;
      return pc;
    },
    [send, cleanup, notify]
  );

  // ---- actions -----------------------------------------------------------------
  const startCall = useCallback(
    async (peer, video) => {
      if (callRef.current) return notify('You are already in a call');
      if (!socket?.connected) return notify('Not connected to the server');
      if (!navigator.mediaDevices?.getUserMedia) return notify('Calls need a secure (https) page');
      setCall({ peer, video, status: 'calling', incoming: false, muted: false, camOff: false });
      try {
        await getMedia(video);
      } catch (err) {
        cleanup();
        return notify(mediaError(err, video));
      }
      socket.emit('call:invite', { toUserId: peer.id, video }, (res) => {
        if (!res?.ok) {
          cleanup();
          notify(res?.error || 'Could not start the call');
        }
      });
      ringTimer.current = setTimeout(() => {
        if (callRef.current?.status === 'calling') {
          send('call:end', { toUserId: peer.id });
          cleanup();
          notify('No answer');
        }
      }, RING_TIMEOUT);
    },
    [socket, getMedia, cleanup, notify, send]
  );

  const acceptCall = useCallback(async () => {
    const c = callRef.current;
    if (!c || c.status !== 'incoming') return;
    try {
      await getMedia(c.video);
    } catch (err) {
      send('call:reject', { toUserId: c.peer.id });
      cleanup();
      return notify(mediaError(err, c.video));
    }
    makePeer(c.peer.id);
    setCall({ ...c, status: 'connecting' });
    send('call:accept', { toUserId: c.peer.id });
  }, [getMedia, makePeer, send, cleanup, notify]);

  const rejectCall = useCallback(() => {
    const c = callRef.current;
    if (c) send('call:reject', { toUserId: c.peer.id });
    cleanup();
  }, [send, cleanup]);

  const endCall = useCallback(() => {
    const c = callRef.current;
    if (c) send('call:end', { toUserId: c.peer.id });
    cleanup();
  }, [send, cleanup]);

  const toggleMute = useCallback(() => {
    const track = localRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setCall((c) => c && { ...c, muted: !track.enabled });
  }, []);

  const toggleCamera = useCallback(() => {
    const track = localRef.current?.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setCall((c) => c && { ...c, camOff: !track.enabled });
  }, []);

  // ---- messages from the other side -------------------------------------------------
  useEffect(() => {
    if (!socket) return undefined;

    const onIncoming = ({ from, video }) => {
      if (callRef.current) return; // busy (the server normally stops this already)
      setCall({ peer: from, video, status: 'incoming', incoming: true, muted: false, camOff: false });
    };

    // the callee said yes: we (the caller) create the offer
    const onAccepted = async ({ userId }) => {
      const c = callRef.current;
      if (!c || c.peer.id !== userId) return;
      clearTimeout(ringTimer.current);
      setCall({ ...c, status: 'connecting' });
      const pc = makePeer(userId);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      send('call:signal', { toUserId: userId, data: { description: pc.localDescription } });
    };

    const onSignal = async ({ fromUserId, data }) => {
      const c = callRef.current;
      const pc = pcRef.current;
      if (!c || c.peer.id !== fromUserId || !pc) return;
      try {
        if (data.description) {
          await pc.setRemoteDescription(data.description);
          for (const cand of pendingIce.current) await pc.addIceCandidate(cand);
          pendingIce.current = [];
          if (data.description.type === 'offer') {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            send('call:signal', { toUserId: fromUserId, data: { description: pc.localDescription } });
          }
        } else if (data.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
          else pendingIce.current.push(data.candidate);
        }
      } catch (err) {
        console.error('[call]', err);
      }
    };

    const onEnded = ({ userId, reason }) => {
      const c = callRef.current;
      if (!c || c.peer.id !== userId) return;
      cleanup();
      notify(reason === 'declined' ? `${c.peer.username} declined the call` : c.status === 'incoming' ? `Missed call from ${c.peer.username}` : 'Call ended');
    };

    // answered on another tab / device of mine
    const onHandled = ({ userId }) => {
      if (callRef.current?.status === 'incoming' && callRef.current.peer.id === userId) cleanup();
    };

    socket.on('call:incoming', onIncoming);
    socket.on('call:accepted', onAccepted);
    socket.on('call:signal', onSignal);
    socket.on('call:ended', onEnded);
    socket.on('call:handled', onHandled);
    return () => {
      socket.off('call:incoming', onIncoming);
      socket.off('call:accepted', onAccepted);
      socket.off('call:signal', onSignal);
      socket.off('call:ended', onEnded);
      socket.off('call:handled', onHandled);
    };
  }, [socket, makePeer, send, cleanup, notify]);

  // closing the tab / logging out hangs up
  useEffect(() => () => cleanup(), [cleanup]);

  const value = { call, localStream, remoteStream, toast, startCall, acceptCall, rejectCall, endCall, toggleMute, toggleCamera };
  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}
