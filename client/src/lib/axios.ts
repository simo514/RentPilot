import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

// ============================================
// TOKEN STORAGE
// ============================================
// Access token: kept in memory only (short-lived, 15 min).
// Refresh token: persisted so the app stays signed in across reloads and when
// reopened from the iPhone home screen. It is sent in the request body, not a
// cookie, because Safari blocks cross-site cookies.

const REFRESH_KEY = 'rentpilot_refresh_token';
const API_BASE_URL = import.meta.env.VITE_API_URL || '';

let accessToken: string | null = null;

const storage = {
  get: () => {
    try {
      return localStorage.getItem(REFRESH_KEY);
    } catch {
      return null;
    }
  },
  set: (value: string | null) => {
    try {
      if (value) localStorage.setItem(REFRESH_KEY, value);
      else localStorage.removeItem(REFRESH_KEY);
    } catch {
      // storage unavailable (e.g. private mode) — session lasts until reload
    }
  },
};

// Clean up the token key used by the previous auth implementation
try {
  localStorage.removeItem('rentpilot_token');
} catch {
  /* ignore */
}

export interface AuthUser {
  id: string;
  username: string;
  role: 'admin';
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export const getRefreshToken = () => storage.get();

export const setSession = (session: Pick<AuthSession, 'accessToken' | 'refreshToken'>) => {
  accessToken = session.accessToken;
  storage.set(session.refreshToken);
};

export const clearSession = () => {
  accessToken = null;
  storage.set(null);
};

export const hasAccessToken = () => accessToken !== null;

// Called when the session can't be recovered (refresh token expired / revoked)
let onSessionExpired: () => void = () => {};
export const setSessionExpiredHandler = (fn: () => void) => {
  onSessionExpired = fn;
};

// ============================================
// REFRESH (single-flight)
// ============================================
// Refresh tokens are rotated on every use, so concurrent 401s must share
// one refresh request instead of each sending their own.
let refreshPromise: Promise<AuthSession> | null = null;

export const refreshSession = (): Promise<AuthSession> => {
  if (refreshPromise) return refreshPromise;

  const refreshToken = storage.get();
  if (!refreshToken) return Promise.reject(new Error('No refresh token'));

  refreshPromise = axios
    .post<AuthSession>(`${API_BASE_URL}/api/auth/refresh`, { refreshToken })
    .then(({ data }) => {
      setSession(data);
      return data;
    })
    .catch((error: AxiosError) => {
      // Only drop the session if the server rejected it — keep it on network errors
      if (error.response?.status === 401) clearSession();
      throw error;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
};

// ============================================
// AXIOS INSTANCE
// ============================================
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

const AUTH_ENDPOINTS = ['/api/auth/login', '/api/auth/refresh', '/api/auth/logout'];

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    const isAuthEndpoint = AUTH_ENDPOINTS.some((url) => original?.url?.includes(url));

    if (error.response?.status === 401 && original && !original._retry && !isAuthEndpoint) {
      original._retry = true;
      try {
        const session = await refreshSession();
        original.headers.Authorization = `Bearer ${session.accessToken}`;
        return api(original);
      } catch (refreshError) {
        if ((refreshError as AxiosError)?.response?.status === 401 || !storage.get()) {
          onSessionExpired();
        }
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  }
);

export default api;
