import { Alert, Platform } from 'react-native';

/**
 * Onay sorusu ve bilgi mesajı. Telefonda Alert kullanılır. Tarayıcıda (önizleme) Alert çalışmaz,
 * window.confirm da önizleme çerçevesinde engellenebildiği için uygulama içi pencere (DialogHost) gösterilir.
 */
export type DialogRequest = {
  title: string;
  message: string;
  okText: string;
  cancelText: string | null;
  resolve: (ok: boolean) => void;
};

let show: ((d: DialogRequest) => void) | null = null;

/** DialogHost bileşeni kendini buraya kaydeder. */
export function registerDialogHost(fn: ((d: DialogRequest) => void) | null) {
  show = fn;
}

export function confirm(title: string, message: string, okText = 'Tamam'): Promise<boolean> {
  if (Platform.OS === 'web') {
    if (!show) return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? true);
    return new Promise((resolve) => show!({ title, message, okText, cancelText: 'Vazgeç', resolve }));
  }
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Vazgeç', style: 'cancel', onPress: () => resolve(false) },
      { text: okText, onPress: () => resolve(true) },
    ]),
  );
}

/** Bilgi / hata mesajı. */
export function notify(title: string, message: string) {
  if (Platform.OS === 'web') {
    if (show) show({ title, message, okText: 'Tamam', cancelText: null, resolve: () => {} });
    else globalThis.alert?.(`${title}\n\n${message}`);
  } else Alert.alert(title, message);
}
