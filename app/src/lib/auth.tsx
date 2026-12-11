import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { registerForPush, unregisterPush } from './push';
import { IS_DEMO, supabase } from './supabase';
import type { Personnel } from './types';

type AuthState = {
  loading: boolean;
  session: Session | null;
  me: Personnel | null;
  refreshMe: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/**
 * Kalıcı giriş: Supabase oturumu telefonda (AsyncStorage) saklanır ve kendini yeniler; uygulama her açılışta
 * giriş ekranını atlayıp doğrudan role göre ana ekrana gider. Personel bilgisi de saklanır: açılışta internet
 * yoksa son bilinen bilgiyle devam edilir ("Oturum kapandı" denmez).
 */
const ME_KEY = 'saha-me';
type CachedMe = { uid: string; me: Personnel };
const native = Platform.OS !== 'web' && !IS_DEMO;

async function readCachedMe(uid: string): Promise<Personnel | null> {
  try {
    const raw = await AsyncStorage.getItem(ME_KEY);
    const c = raw ? (JSON.parse(raw) as CachedMe) : null;
    return c?.uid === uid ? c.me : null;
  } catch {
    return null;
  }
}
const writeCachedMe = (v: CachedMe | null) =>
  (v ? AsyncStorage.setItem(ME_KEY, JSON.stringify(v)) : AsyncStorage.removeItem(ME_KEY)).catch(() => {});

// Telefonda uygulama öne gelince jeton yenilemesini başlat, arka plana geçince durdur (Supabase önerisi)
if (native) {
  AppState.addEventListener('change', (st) => {
    if (st === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Personnel | null>(null);

  const loadMe = useCallback(async (s: Session | null) => {
    if (!s) {
      setMe(null);
      return;
    }
    const { data, error } = await supabase.rpc('link_me');
    if (error) {
      // Sunucuya ulaşılamadı: son bilinen personel bilgisiyle devam et
      setMe(await readCachedMe(s.user.id));
      return;
    }
    const row = data as Personnel | null;
    const ok = row && row.id ? row : null;
    setMe(ok);
    writeCachedMe(ok ? { uid: s.user.id, me: ok } : null);
    if (ok) registerForPush();
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadMe(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      loadMe(s);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadMe]);

  const value: AuthState = {
    loading,
    session,
    me,
    refreshMe: () => loadMe(session),
    signOut: async () => {
      await unregisterPush().catch(() => {});
      await writeCachedMe(null);
      await supabase.auth.signOut();
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
