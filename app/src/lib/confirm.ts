import { Alert, Platform } from 'react-native';

/** Onay sorusu. Telefonda Alert, tarayıcı önizlemesinde window.confirm kullanılır (Alert web'de çalışmaz). */
export function confirm(title: string, message: string, okText = 'Tamam'): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? true);
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Vazgeç', style: 'cancel', onPress: () => resolve(false) },
      { text: okText, onPress: () => resolve(true) },
    ]),
  );
}

/** Bilgi / hata mesajı. */
export function notify(title: string, message: string) {
  if (Platform.OS === 'web') globalThis.alert?.(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}
