import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createApiClient } from '../services/apiClient.js';
import { authService } from '../services/authService.js';

export const AuthContext = createContext(null);

// The refresh token lives only until the tab closes. Access tokens stay in memory.
const KEY = 'team15.refreshToken';
const storage = {
  read: () => { try { return sessionStorage.getItem(KEY); } catch { return null; } },
  write: (value) => { try { sessionStorage.setItem(KEY, value); } catch { /* the session still works until a reload */ } },
  clear: () => { try { sessionStorage.removeItem(KEY); } catch { /* nothing to clear */ } },
};
const REFRESH_EARLY_MS = 60_000;

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [status, setStatus] = useState(() => (storage.read() ? 'loading' : 'signedOut'));
  const [notice, setNotice] = useState('');
  const current = useRef(null);
  const refreshing = useRef(null);

  const keep = useCallback((next) => {
    current.current = next;
    storage.write(next.refreshToken);
    setSession(next);
    setStatus('signedIn');
    setNotice('');
  }, []);

  const end = useCallback((message = '') => {
    current.current = null;
    storage.clear();
    setSession(null);
    setStatus('signedOut');
    setNotice(message);
  }, []);

  // Several requests may need a new token at once: they share one refresh.
  const refresh = useCallback(() => {
    const refreshToken = current.current?.refreshToken ?? storage.read();
    if (!refreshToken) return Promise.reject(new Error('No session'));
    refreshing.current ??= authService.refresh(refreshToken)
      .then((next) => { keep(next); return next.accessToken; })
      .catch((error) => { end('Your session ended. Sign in again.'); throw error; })
      .finally(() => { refreshing.current = null; });
    return refreshing.current;
  }, [keep, end]);

  // Back after a page reload, while the tab is still open.
  useEffect(() => {
    if (storage.read() && !current.current) refresh().catch(() => {});
  }, [refresh]);

  useEffect(() => {
    if (!session) return undefined;
    const timer = setTimeout(() => refresh().catch(() => {}), Math.max(0, session.expiresAt - Date.now() - REFRESH_EARLY_MS));
    return () => clearTimeout(timer);
  }, [session, refresh]);

  const getAccessToken = useCallback(async () => {
    const now = current.current;
    if (!now) throw new Error('Not signed in');
    return now.expiresAt - Date.now() < REFRESH_EARLY_MS / 2 ? refresh() : now.accessToken;
  }, [refresh]);

  const value = useMemo(() => ({
    status,
    user: session?.user ?? null,
    notice,
    getAccessToken,
    async signIn(email, password) {
      const result = await authService.signIn(email.trim(), password);
      if (result.session) keep(result.session);
      return result;
    },
    async completeNewPassword(challenge, newPassword) {
      const result = await authService.completeNewPassword(challenge, newPassword);
      if (result.session) keep(result.session);
      return result;
    },
    async signOut() {
      const refreshToken = current.current?.refreshToken;
      end();
      await authService.signOut(refreshToken);
    },
    api: createApiClient({ getAccessToken, refresh, onSignedOut: () => end('Your session ended. Sign in again.'), fetchImpl: (...args) => fetch(...args) }),
  }), [status, session, notice, keep, end, refresh, getAccessToken]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
