import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Text } from 'react-native';

import { DialogHost } from '@/components/dialog-host';
import { colors } from '@/components/ui';
import { AuthProvider } from '@/lib/auth';
import { SCREEN_NO } from '@/lib/screen-numbers';
import { listenNotificationTaps } from '@/lib/push';
import { IS_DEMO } from '@/lib/supabase';

export default function RootLayout() {
  useEffect(() => listenNotificationTaps(), []);
  return (
    <AuthProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={({ route }) => ({
          // Önizlemede başlığın soluna ekran numarası
          ...(IS_DEMO && {
            headerTitle: ({ children }: { children: string }) => (
              <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 17 }} numberOfLines={1}>
                <Text testID="ekran-no" style={{ opacity: 0.75 }}>
                  {SCREEN_NO[route.name] ?? '?'}{' '}
                </Text>
                {children}
              </Text>
            ),
          }),
          headerStyle: { backgroundColor: colors.primary },
          headerTintColor: '#FFFFFF',
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: colors.bg },
          headerBackTitle: 'Geri',
        })}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="giris" options={{ headerShown: false }} />
        <Stack.Screen name="personel" options={{ title: 'İşlerim', headerBackVisible: false }} />
        <Stack.Screen name="formen" options={{ title: 'Projeler', headerBackVisible: false }} />
        <Stack.Screen name="yonetici" options={{ title: 'Yönetim', headerBackVisible: false }} />
        <Stack.Screen name="proje/[id]" options={{ title: 'Proje Adımları' }} />
        <Stack.Screen name="yeni-proje" options={{ title: 'Yeni Proje' }} />
        <Stack.Screen name="personeller" options={{ title: 'Personel' }} />
        <Stack.Screen name="aktivitelerim" options={{ title: 'Aktivitelerim' }} />
        <Stack.Screen name="vardiyalar" options={{ title: 'Vardiyalar' }} />
        <Stack.Screen name="sablonlar" options={{ title: 'Adım Şablonları' }} />
        <Stack.Screen name="personel-duzenle" options={{ title: 'Personel Bilgileri' }} />
        <Stack.Screen name="malzeme-talebi" options={{ title: 'Malzeme Talebi' }} />
        <Stack.Screen name="izin-talebi" options={{ title: 'İzin Talebi' }} />
        <Stack.Screen name="onaylar" options={{ title: 'Onay Bekleyenler' }} />
        <Stack.Screen name="ekibim" options={{ title: 'Ekibim' }} />
        <Stack.Screen name="raporlar" options={{ title: 'Vardiya Raporları' }} />
        <Stack.Screen name="mesai/index" options={{ title: 'Mesai' }} />
        <Stack.Screen name="mesai/yeni" options={{ title: 'Yeni Mesai Planı' }} />
        <Stack.Screen name="mesai/[id]" options={{ title: 'Mesai' }} />
        <Stack.Screen name="mesai-rapor" options={{ title: 'Mesai Raporu' }} />
        <Stack.Screen name="mesailerim" options={{ title: 'Mesailerim' }} />
        <Stack.Screen name="stok/index" options={{ title: 'Stok' }} />
        <Stack.Screen name="stok/giris" options={{ title: 'Depo Girişi' }} />
        <Stack.Screen name="stok/[id]" options={{ title: 'Stok' }} />
        <Stack.Screen name="ekipler" options={{ title: 'Ekipler ve Tatiller' }} />
        <Stack.Screen name="talepler" options={{ title: 'Talepler' }} />
        <Stack.Screen name="kayit" options={{ title: 'Kayıt Ol' }} />
        <Stack.Screen name="kayitlar" options={{ title: 'Kayıt Onayları' }} />
      </Stack>
      <DialogHost />
    </AuthProvider>
  );
}
