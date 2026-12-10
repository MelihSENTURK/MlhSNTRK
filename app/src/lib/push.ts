import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { IS_DEMO, supabase } from './supabase';

/**
 * Telefon bildirimleri (Expo push). Giriş yapınca izin istenir ve telefonun bildirim adresi (token) kaydedilir.
 * Postabaşına "Planlanan süre aşıldı" bildirimi sunucudan gelir; basınca bildirimdeki ekran (proje adımları, 8) açılır.
 * Android'de Firebase (google-services.json) yapılandırılmadıysa token alınamaz; uygulama sessizce devam eder.
 */
const native = Platform.OS !== 'web' && !IS_DEMO;
let token: string | null = null;

if (native) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function registerForPush() {
  if (!native) return;
  try {
    if (Platform.OS === 'android')
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Bildirimler',
        importance: Notifications.AndroidImportance.HIGH,
      });
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await supabase.rpc('save_push_token', { p_token: token, p_platform: Platform.OS });
  } catch (e) {
    console.warn('Bildirim kaydı yapılamadı', e);
  }
}

export async function unregisterPush() {
  if (!native || !token) return;
  await supabase.rpc('delete_push_token', { p_token: token });
  token = null;
}

/** Bildirime basınca bildirimdeki ekranı aç (uygulama kapalıyken açıldıysa da) */
export function listenNotificationTaps() {
  if (!native) return () => {};
  const open = (r: Notifications.NotificationResponse | null) => {
    const url = r?.notification.request.content.data?.url;
    if (typeof url === 'string' && url.startsWith('/')) router.push(url as never);
  };
  Notifications.getLastNotificationResponseAsync().then(open);
  const sub = Notifications.addNotificationResponseReceivedListener(open);
  return () => sub.remove();
}
