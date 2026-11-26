import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://jnfdtvsgqnefaipjjuya.supabase.co';
// Herkese açık (publishable) anahtar: uygulamaya gömülmesi güvenlidir, veriyi RLS kuralları korur.
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_U37jIji7zbmZRbw3NkOPSw_aqE_kdwc';

/** Tarayıcı önizlemesi: EXPO_PUBLIC_DEMO=1 ile derlenince gerçek veritabanı yerine örnek veri kullanılır. */
export const IS_DEMO = process.env.EXPO_PUBLIC_DEMO === '1';

const realClient = () =>
  createClient(url, anonKey, {
    auth: {
      storage: Platform.OS === 'web' && typeof window === 'undefined' ? undefined : AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });

export const supabase: ReturnType<typeof realClient> = IS_DEMO
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('./demo/client').demoClient as ReturnType<typeof realClient>)
  : realClient();

/** Supabase hatasını kullanıcıya gösterilecek Türkçe metne çevirir. */
export function errorText(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (msg.includes('work_logs_one_open')) return 'Önce devam eden işinizi bitirin';
  if (msg.includes('Invalid login') || msg.includes('Token has expired')) return 'Kod hatalı ya da süresi dolmuş';
  if (msg.includes('Failed to fetch') || msg.includes('Network')) return 'İnternet bağlantısı yok';
  return msg;
}
