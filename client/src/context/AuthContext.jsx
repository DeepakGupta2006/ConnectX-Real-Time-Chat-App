// Owner: Member 1 (Frontend Developer)
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, TOKEN_KEY } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getToken());
  const [user, setUser] = useState(null);
  // 'loading' while a saved session is being restored, 'unreachable' if the server never answered
  const [status, setStatus] = useState(() => (getToken() ? 'loading' : 'ready'));
  const [attempt, setAttempt] = useState(0); // bump it to try again

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const saveSession = useCallback(({ token: t, user: u }) => {
    localStorage.setItem(TOKEN_KEY, t);
    setToken(t);
    setUser(u);
  }, []);

  // On first load: if a token is saved, check it is still valid and fetch the profile.
  // IMPORTANT: only a real 401/404 (token expired or user deleted) logs the user out.
  // On a free host the server may be asleep and answer slowly, with an error, or not at all for up to
  // a minute - that must NOT sign anybody out, so we keep the token and try again for a while.
  useEffect(() => {
    if (!getToken()) return undefined;
    let cancelled = false;
    let timer;
    const MAX_TRIES = 15; // 15 tries, 4 seconds apart = about a minute
    setStatus('loading');

    const tryOnce = async (n) => {
      if (!getToken()) return; // logged out meanwhile
      try {
        const { user: u } = await api.me();
        if (cancelled) return;
        setUser(u);
        setStatus('ready');
      } catch (err) {
        if (cancelled) return;
        if (err.status === 401 || err.status === 404) {
          logout();
          setStatus('ready');
        } else if (n >= MAX_TRIES) {
          setStatus('unreachable');
        } else {
          timer = setTimeout(() => tryOnce(n + 1), 4000);
        }
      }
    };
    tryOnce(1);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [logout, attempt]);

  // any API call that gets a 401 logs the user out
  useEffect(() => {
    window.addEventListener('connectx:unauthorized', logout);
    return () => window.removeEventListener('connectx:unauthorized', logout);
  }, [logout]);

  const login = async (email, password) => saveSession(await api.login(email, password));
  const register = async (username, email, password) =>
    saveSession(await api.register(username, email, password));
  const updateProfile = async (patch) => setUser((await api.updateProfile(patch)).user);

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        loading: status === 'loading',
        unreachable: status === 'unreachable',
        retry: () => setAttempt((a) => a + 1),
        login,
        register,
        logout,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
