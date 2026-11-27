import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { errorText } from './supabase';

/**
 * Ekran her açıldığında veriyi yükler; aşağı çekince yeniler.
 * refreshMs verilirse ekran açıkken o aralıkla sessizce (yükleniyor göstermeden) yeniler.
 */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[] = [], refreshMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await loader());
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, deps);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const quiet = useCallback(async () => {
    try {
      setData(await loader());
      setError('');
    } catch {
      // arka plan yenilemesindeki hata (ör. bağlantı kopması) ekranı bozmasın; sonraki denemede düzelir
    }
  }, deps);

  useFocusEffect(
    useCallback(() => {
      run();
      if (!refreshMs) return;
      const t = setInterval(quiet, refreshMs);
      return () => clearInterval(t);
    }, [run, quiet, refreshMs]),
  );

  return { data, loading, error, reload: run };
}

/** Supabase sorgusunun hatasını fırlatır, veriyi döndürür. */
export async function must<T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw error;
  return data as T;
}
