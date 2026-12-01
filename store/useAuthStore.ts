```ts
import { create } from 'zustand';
import type { Session, User as AuthUser } from '@supabase/supabase-js';
import type { User } from '@/types';
import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  isSubmitting: boolean;
  authError: string | null;
  login: (email: string, password: string) => Promise<boolean>;
  signup: (firstName: string, lastName: string, email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  initializeAuth: () => Promise<void>;
  clearError: () => void;
}

type UserRow = Database['public']['Tables']['users']['Row'];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_LOGIN_ERROR = 'Connexion impossible. Réessayez.';
const GENERIC_SIGNUP_ERROR = 'Inscription impossible. Réessayez.';
const GENERIC_LOGOUT_ERROR = 'Déconnexion impossible. Réessayez.';

let authListenerRegistered = false;

const mapDatabaseUserToUser = (row: UserRow): User => ({
  id: row.id,
  firstName: row.firstName ?? '',
  lastName: row.lastName ?? '',
  email: row.email ?? '',
  phone: row.phone ?? '',
  avatarUrl: row.avatarUrl ?? undefined,
  profileType: row.profileType ?? 'personal',
  twoFactorEnabled: row.twoFactorEnabled,
  biometricEnabled: row.biometricEnabled,
  locale: row.locale ?? 'fr-FR',
  created_at: row.created_at,
} as User);

const mapAuthUserToUser = (authUser: AuthUser): User => {
  const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  return {
    id: authUser.id,
    firstName: str(meta.firstName),
    lastName: str(meta.lastName),
    email: authUser.email ?? '',
    phone: str(meta.phone),
    avatarUrl: str(meta.avatarUrl) || undefined,
    profileType: str(meta.profileType) || 'personal',
    twoFactorEnabled: false,
    biometricEnabled: false,
    locale: str(meta.locale) || 'fr-FR',
    created_at: authUser.created_at ?? new Date().toISOString(),
  } as User;
};

const fetchUserProfile = async (authUser: AuthUser): Promise<User> => {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', authUser.id)
      .single();
    if (error || !data) {
      if (error) console.warn('[auth] profile fetch failed:', error.message);
      return mapAuthUserToUser(authUser);
    }
    return mapDatabaseUserToUser(data);
  } catch (e) {
    console.warn('[auth] profile fetch threw:', e);
    return mapAuthUserToUser(authUser);
  }
};

const mapAuthError = (message: string | undefined, fallback: string): string => {
  const msg = (message ?? '').toLowerCase();
  if (msg.includes('invalid login credentials')) return 'Adresse e-mail ou mot de passe incorrect.';
  if (msg.includes('already registered') || msg.includes('already been registered')) {
    return 'Un compte existe déjà avec cet e-mail.';
  }
  if (msg.includes('password should be at least')) return 'Le mot de passe doit contenir au moins 8 caractères.';
  if (msg.includes('rate limit') || msg.includes('too many')) {
    return 'Trop de tentatives. Réessayez dans quelques minutes.';
  }
  if (msg.includes('fetch') || msg.includes('network')) {
    return 'Connexion au serveur impossible. Vérifiez votre connexion.';
  }
  return fallback;
};

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isInitializing: true,
  isSubmitting: false,
  authError: null,

  initializeAuth: async () => {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      const session: Session | null = data.session;

      if (session?.user) {
        const user = await fetchUserProfile(session.user);
        set({ user, isAuthenticated: true });
      } else {
        set({ user: null, isAuthenticated: false });
      }

      if (!authListenerRegistered) {
        authListenerRegistered = true;
        supabase.auth.onAuthStateChange((event, nextSession) => {
          if (event === 'SIGNED_OUT') {
            set({ user: null, isAuthenticated: false });
            return;
          }
          if (event === 'SIGNED_IN' && nextSession?.user && get().user?.id !== nextSession.user.id) {
            // Defer to avoid awaiting supabase calls inside the auth callback.
            const authUser = nextSession.user;
            setTimeout(() => {
              fetchUserProfile(authUser).then((user) => {
                set({ user, isAuthenticated: true });
              });
            }, 0);
          }
        });
      }
    } catch (e) {
      console.warn('[auth] initializeAuth failed:', e);
      set({ user: null, isAuthenticated: false });
    } finally {
      set({ isInitializing: false });
    }
  },

  login: async (email, password) => {
    set({ isSubmitting: true, authError: null });
    try {
      const trimmedEmail = email.trim();

      if (!trimmedEmail || !password) {
        set({ authError: 'Veuillez renseigner votre e-mail et votre mot de passe.' });
        return false;
      }
      if (!EMAIL_RE.test(trimmedEmail)) {
        set({ authError: 'Adresse e-mail invalide.' });
        return false;
      }
      if (password.length < 6) {
        set({ authError: 'Le mot de passe doit contenir au moins 6 caractères.' });
        return false;
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        set({ authError: mapAuthError(error.message, GENERIC_LOGIN_ERROR) });
        return false;
      }
      if (!data.user) {
        set({ authError: GENERIC_LOGIN_ERROR });
        return false;
      }

      const user = await fetchUserProfile(data.user);
      set({ user, isAuthenticated: true, authError: null });
      return true;
    } catch (e) {
      console.warn('[auth] login failed:', e);
      set({ authError: GENERIC_LOGIN_ERROR });
      return false;
    } finally {
      set({ isSubmitting: false });
    }
  },

  signup: async (firstName, lastName, email, password) => {
    set({ isSubmitting: true, authError: null });
    try {
      const trimmedFirst = firstName.trim();
      const trimmedLast = lastName.trim();
      const trimmedEmail = email.trim();

      if (!trimmedFirst || !trimmedLast || !trimmedEmail || !password) {
        set({ authError: 'Veuillez remplir tous les champs obligatoires.' });
        return false;
      }
      if (!EMAIL_RE.test(trimmedEmail)) {
        set({ authError: 'Adresse e-mail invalide.' });
        return false;
      }
      if (password.length < 8) {
        set({ authError: 'Le mot de passe doit contenir au moins 8 caractères.' });
        return false;
      }

      const { data: authData, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: {
            firstName: trimmedFirst,
            lastName: trimmedLast,
          },
        },
      });

      if (error) {
        set({ authError: mapAuthError(error.message, GENERIC_SIGNUP_ERROR) });
        return false;
      }
      if (!authData.user) {
        set({ authError: GENERIC_SIGNUP_ERROR });
        return false;
      }

      // handle_new_user trigger has already populated public.users.
      const user = await fetchUserProfile(authData.user);
      set({ user, isAuthenticated: true, authError: null });
      return true;
    } catch (e) {
      console.warn('[auth] signup failed:', e);
      set({ authError: GENERIC_SIGNUP_ERROR });
      return false;
    } finally {
      set({ isSubmitting: false });
    }
  },

  logout: async () => {
    set({ isSubmitting: true, authError: null });
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        set({ authError: GENERIC_LOGOUT_ERROR });
        return;
      }
      set({ user: null, isAuthenticated: false, authError: null });
    } catch (e) {
      console.warn('[auth] logout failed:', e);
      set({ authError: GENERIC_LOGOUT_ERROR });
    } finally {
      set({ isSubmitting: false });
    }
  },

  clearError: () => set({ authError: null }),
}));
```