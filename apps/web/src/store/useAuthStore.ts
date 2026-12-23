import { create } from 'zustand';
import type { UserProfile } from '@mirro/shared';
import { apiFetch, setStoredToken, getStoredToken } from '../lib/api';

interface AuthState {
  user: UserProfile | null;
  token: string | null;
  hydrated: boolean;
  loading: boolean;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<string | undefined>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: getStoredToken(),
  hydrated: false,
  loading: false,

  async hydrate() {
    const token = getStoredToken();
    if (!token) {
      set({ user: null, token: null, hydrated: true });
      return;
    }
    try {
      const data = await apiFetch<{ user: UserProfile }>('/api/auth/me');
      set({ user: data.user, token, hydrated: true });
    } catch {
      setStoredToken(null);
      set({ user: null, token: null, hydrated: true });
    }
  },

  async login(email, password) {
    set({ loading: true });
    try {
      const data = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setStoredToken(data.token);
      set({ user: data.user, token: data.token, loading: false, hydrated: true });
    } catch (err) {
      set({ loading: false });
      throw err;
    }
  },

  async register(name, email, password) {
    set({ loading: true });
    try {
      const data = await apiFetch<{
        user: UserProfile;
        token: string;
        defaultWorkspaceId?: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      });
      setStoredToken(data.token);
      set({ user: data.user, token: data.token, loading: false, hydrated: true });
      return data.defaultWorkspaceId;
    } catch (err) {
      set({ loading: false });
      throw err;
    }
  },

  async logout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear local state regardless
    }
    setStoredToken(null);
    set({ user: null, token: null });
  },
}));
