// app.json'daki ayarları kullanır.
// - Tarayıcı önizlemesi (EXPO_PUBLIC_DEMO=1) derlenirken tüm ekranlar tek dosyada paketlenir, böylece önizleme
//   tek bir HTML sayfası olarak yayınlanabilir.
// - Firebase (google-services.json) varsa Android bildirimleri (FCM) için eklenir. Dosya GitHub Actions'ta
//   GOOGLE_SERVICES_JSON sırrından yazılır; yoksa uygulama bildirimsiz derlenir.
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  if (fs.existsSync(path.join(__dirname, 'google-services.json')))
    config = { ...config, android: { ...config.android, googleServicesFile: './google-services.json' } };
  if (process.env.EXPO_PUBLIC_DEMO !== '1') return config;
  return {
    ...config,
    plugins: config.plugins.map((p) => (p === 'expo-router' ? ['expo-router', { asyncRoutes: false }] : p)),
  };
};
