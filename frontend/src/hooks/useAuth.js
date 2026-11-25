import { useContext } from 'react';
import { AuthContext } from '../context/AuthContext.jsx';

// The signed-in user, and sign in, sign out and the API client.
export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside AuthProvider.');
  return auth;
}
