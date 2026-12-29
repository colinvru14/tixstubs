import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api, CurrentUser } from './api';
import { clearEventLists } from './Dashboard/components/EventTile/listCache';
import { clearFeed } from './Dashboard/components/Feed/useFeed';
import { clearBands } from './Dashboard/components/Band/BandPage';
import { clearFestivalPages } from './Dashboard/components/FestivalPage/FestivalPage';
import { clearProfiles } from './Dashboard/components/Profile/ProfilePage';
import { clearDiscover } from './Dashboard/components/Discover/useDiscover';
import { turnOffBrowserPush } from './Dashboard/components/Notifications/browserPush';

type AuthState =
  | { status: 'loading' }
  | { status: 'out' }
  | { status: 'in'; user: CurrentUser };

interface AuthContextValue {
  auth: AuthState;
  /** Asks the server who is logged in (after login/signup) and updates the state. */
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Checks the login session once when the app loads, before any page is drawn,
 * so a logged-out visitor never sees the dashboard (and no full-page redirect is needed).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' });

  const refresh = useCallback(async () => {
    try {
      const response = await api.get<CurrentUser>('me/');
      setAuth({ status: 'in', user: response.data });
    } catch {
      setAuth({ status: 'out' });
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await turnOffBrowserPush().catch((error) => console.error(error)); // while we can still say whose it was
      await api.post('logout/');
    } finally {
      clearEventLists(); // the next person to log in here mustn't see these
      clearFeed();
      clearBands();
      clearFestivalPages();
      clearProfiles();
      clearDiscover();
      setAuth({ status: 'out' });
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return <AuthContext.Provider value={{ auth, refresh, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}

/** The logged-in user. Only use inside <RequireAuth>. */
export function useUser(): CurrentUser {
  const { auth } = useAuth();
  if (auth.status !== 'in') throw new Error('useUser needs a logged-in user');
  return auth.user;
}

/** Whether they have the import from setlist.fm, which only some people do for now. */
export function useSetlistFmImport(): boolean {
  return useUser().beta?.includes('setlistfm_import') ?? false;
}

/**
 * Pages for logged-in users: nothing is drawn until the session is known.
 * visitors: what someone who isn't logged in sees at "/"; anywhere else they're sent to log in.
 */
export function RequireAuth({ children, visitors }: { children: ReactNode; visitors?: ReactNode }) {
  const { auth } = useAuth();
  const { pathname, search } = useLocation();
  if (auth.status === 'loading') return null;
  if (auth.status === 'out') return visitors && pathname === '/' ? <>{visitors}</> : <Navigate to="/login" replace state={pathname === '/go' ? { go: `/go${search}` } : null} />;
  return <>{children}</>;
}

/** Login and signup: someone already logged in goes straight to the dashboard. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { auth } = useAuth();
  // where a notification or email was taking them before they had to log in
  const go = (useLocation().state as { go?: string } | null)?.go;
  if (auth.status === 'loading') return null;
  if (auth.status === 'in') return <Navigate to={go ?? '/dashboard'} replace />;
  return <>{children}</>;
}
