'use client';

import { createContext, useContext, useEffect, useState, useRef, ReactNode } from 'react';
import api, { saveToken, clearToken, invalidateCategoriesCache, invalidateProductsCache } from '../lib/api';
import toast from 'react-hot-toast';

export interface User {
  uid: string;
  email: string;
  phone?: string;
  name?: string;
  role: 'buyer' | 'vendor' | 'admin';
  status?: 'pending' | 'approved' | 'rejected';
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const refreshSequence = useRef(0);
  const lastRefresh = useRef(0);
  const loggingOut = useRef(false);

  const fetchUser = async () => {
    if (loggingOut.current) return;
    const sequence = ++refreshSequence.current;
    lastRefresh.current = Date.now();
    try {
      const res = await api.get('/auth/me');
      if (sequence !== refreshSequence.current) return;
      setUser(res.data.user);
      // Persist the refreshed token so the edge middleware cookie stays valid
      if (res.data.token) {
        saveToken(res.data.token);
      }
    } catch (err: any) {
      if (sequence !== refreshSequence.current) return;
      if (err?.response?.status === 401) {
        setUser(null);
        clearToken();
      } else {
        console.warn('Could not refresh user session:', err?.message || err);
        // Keep an existing session visible during a transient network failure.
      }
    } finally {
      if (sequence === refreshSequence.current) setLoading(false);
    }
  };

  useEffect(() => {
    void fetchUser();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRefresh.current > 60_000) void fetchUser();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'medox_token' && event.key !== null) return;
      if (!event.newValue) {
        ++refreshSequence.current;
        setUser(null);
        setLoading(false);
      } else {
        void fetchUser();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('storage', onStorage);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const refreshUser = async () => {
    await fetchUser();
  };

  const logout = async () => {
    loggingOut.current = true;
    ++refreshSequence.current;
    setUser(null);
    invalidateCategoriesCache();
    invalidateProductsCache();
    try {
      await api.post('/auth/logout');
    } catch (err) {
      if ((err as any)?.response?.status !== 401) {
        toast.error('Signed out on this device. Server session revocation could not be confirmed.');
      }
    } finally {
      clearToken();
      loggingOut.current = false;
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, refreshUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
