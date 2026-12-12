// Owner: Member 1 (Frontend Developer)
import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { ChatProvider } from './context/ChatContext'; // Member 4
import { CallProvider } from './context/CallContext'; // Member 4 (voice & video calls)
import CallOverlay from './components/CallOverlay';
import Login from './pages/Login';
import Register from './pages/Register';
import Chat from './pages/Chat';

function Splash({ unreachable, onRetry }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="splash">
      <div className="splash-box">
        <div className="logo-badge">X</div>
        {unreachable ? (
          <>
            <p className="muted">Can't reach the server right now. You are still signed in.</p>
            <button className="btn primary" onClick={onRetry}>Try again</button>
          </>
        ) : (
          slow && <p className="muted">Waking up the server… this can take up to a minute.</p>
        )}
      </div>
    </div>
  );
}

// While the saved login is being checked we show the splash screen - never the login page,
// so a slow or sleeping server does not look like a logout.
function useGate() {
  const { user, loading, unreachable, retry } = useAuth();
  const splash = loading ? <Splash /> : unreachable ? <Splash unreachable onRetry={retry} /> : null;
  return { user, splash };
}

// Only logged-in users get in. ChatProvider (socket + chat state) lives only here,
// so the socket opens on login and closes on logout.
function Protected({ children }) {
  const { user, splash } = useGate();
  if (splash) return splash;
  if (!user) return <Navigate to="/login" replace />;
  return (
    <ChatProvider>
      <CallProvider>
        {children}
        <CallOverlay />
      </CallProvider>
    </ChatProvider>
  );
}

function GuestOnly({ children }) {
  const { user, splash } = useGate();
  if (splash) return splash;
  return user ? <Navigate to="/" replace /> : children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
      <Route path="/" element={<Protected><Chat /></Protected>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
