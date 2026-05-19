import { create } from 'zustand';
import { getUserIdFromAccessToken } from '../lib/jwt';
import type { AuthUser } from '../types/auth';

const TOKEN_KEY = 'token';
const REFRESH_KEY = 'refreshToken';

function userFromStoredAccessToken(token: string | null): AuthUser | null {
  if (!token) return null;
  const id = getUserIdFromAccessToken(token);
  if (id == null) return null;
  return { id, username: '', email: '' };
}

interface AuthState {
  user: AuthUser | null;
  /** access JWT (для axios — той самий ключ `token`, що вже був) */
  token: string | null;
  refreshToken: string | null;
  isAuth: boolean;
  setSession: (payload: { user: AuthUser; accessToken: string; refreshToken: string }) => void;
  logout: () => void;
}

const initialToken = localStorage.getItem(TOKEN_KEY);

export const useAuthStore = create<AuthState>()((set) => ({
  /** Після F5 сесія тільки в localStorage — відновлюємо id з JWT, інакше is_owner / creator не збігаються */
  user: userFromStoredAccessToken(initialToken),
  token: initialToken,
  refreshToken: localStorage.getItem(REFRESH_KEY),
  isAuth: !!initialToken,

  setSession: ({ user, accessToken, refreshToken }) => {
    localStorage.setItem(TOKEN_KEY, accessToken);
    localStorage.setItem(REFRESH_KEY, refreshToken);
    set({
      user,
      token: accessToken,
      refreshToken,
      isAuth: true,
    });
  },

  logout: () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
    set({ user: null, token: null, refreshToken: null, isAuth: false });
  },
}));
