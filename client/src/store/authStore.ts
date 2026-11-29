import { create } from 'zustand';
import api, {
  AuthSession,
  AuthUser,
  clearSession,
  getRefreshToken,
  hasAccessToken,
  refreshSession,
  setSession,
  setSessionExpiredHandler,
} from '../lib/axios';

interface AuthStore {
  isAuthenticated: boolean;
  user: AuthUser | null;
  loading: boolean;
  /** true once the initial "am I signed in?" check has finished */
  initialized: boolean;
  error: string | null;
  login: (username: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  clearError: () => void;
}

const useAuthStore = create<AuthStore>()((set, get) => ({
  isAuthenticated: false,
  user: null,
  loading: false,
  initialized: false,
  error: null,

  login: async (username: string, password: string) => {
    set({ loading: true, error: null });
    try {
      const { data } = await api.post<AuthSession & { success: boolean }>('/api/auth/login', {
        username,
        password,
      });
      setSession(data);
      set({ isAuthenticated: true, user: data.user, loading: false, initialized: true, error: null });
      return true;
    } catch (error: any) {
      const status: number | undefined = error.response?.status;
      const serverMessage =
        typeof error.response?.data === 'object' ? error.response?.data?.message : undefined;
      const errorMessage =
        serverMessage ||
        (!error.response
          ? 'Cannot reach the server. Check your connection, or make sure you are on the main app address.'
          : status === 429
            ? 'Too many attempts. Please wait 15 minutes and try again.'
            : status && status >= 500
              ? `The server is starting up or unavailable (error ${status}). Wait a minute and try again.`
              : `Login failed (error ${status}). Please try again.`);
      set({ loading: false, error: errorMessage, isAuthenticated: false, user: null });
      return false;
    }
  },

  logout: async () => {
    const refreshToken = getRefreshToken();
    clearSession();
    set({ isAuthenticated: false, user: null, loading: false, error: null });
    try {
      // Revoke the refresh token on the server (best effort)
      await api.post('/api/auth/logout', { refreshToken });
    } catch {
      /* already signed out locally */
    }
  },

  checkAuth: async () => {
    // Already signed in during this page load — nothing to do
    if (get().isAuthenticated && hasAccessToken()) {
      set({ initialized: true });
      return;
    }

    if (!getRefreshToken()) {
      set({ isAuthenticated: false, user: null, initialized: true });
      return;
    }

    set({ loading: true });
    try {
      // Exchange the stored refresh token for a fresh access token + user
      const session = await refreshSession();
      set({ isAuthenticated: true, user: session.user, loading: false, initialized: true });
    } catch {
      set({ isAuthenticated: false, user: null, loading: false, initialized: true });
    }
  },

  changePassword: async (currentPassword: string, newPassword: string) => {
    const { data } = await api.post<AuthSession>('/api/auth/change-password', {
      currentPassword,
      newPassword,
    });
    // Other devices are signed out; this one gets a fresh session
    setSession(data);
    set({ user: data.user });
  },

  clearError: () => set({ error: null }),
}));

// When a refresh fails mid-session, sign out so ProtectedRoute redirects to /login
setSessionExpiredHandler(() => {
  clearSession();
  useAuthStore.setState({ isAuthenticated: false, user: null, loading: false });
});

export default useAuthStore;
