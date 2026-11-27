import { useEffect, useState } from 'react';
import { Modal, Platform, Text, View } from 'react-native';

import { registerDialogHost, type DialogRequest } from '@/lib/confirm';
import { Button, colors } from './ui';

/** Tarayıcıda confirm()/notify() için uygulama içi pencere. Telefonda Alert kullanıldığı için bir şey çizmez. */
export function DialogHost() {
  const [queue, setQueue] = useState<DialogRequest[]>([]);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    registerDialogHost((d) => setQueue((q) => [...q, d]));
    return () => registerDialogHost(null);
  }, []);
  const d = queue[0];
  if (!d) return null;
  const close = (ok: boolean) => {
    d.resolve(ok);
    setQueue((q) => q.slice(1));
  };
  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => close(false)}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 }}>
        <View style={{ backgroundColor: colors.card, borderRadius: 14, padding: 20, gap: 12, maxWidth: 420, width: '100%', alignSelf: 'center' }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{d.title}</Text>
          {!!d.message && <Text style={{ fontSize: 15, color: colors.muted }}>{d.message}</Text>}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
            {d.cancelText && <Button title={d.cancelText} kind="ghost" style={{ flex: 1 }} onPress={() => close(false)} />}
            <Button title={d.okText} style={{ flex: 1 }} onPress={() => close(true)} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
