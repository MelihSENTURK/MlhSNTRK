// app.json'daki ayarları kullanır. Tarayıcı önizlemesi (EXPO_PUBLIC_DEMO=1) derlenirken
// tüm ekranlar tek dosyada paketlenir, böylece önizleme tek bir HTML sayfası olarak yayınlanabilir.
module.exports = ({ config }) => {
  if (process.env.EXPO_PUBLIC_DEMO !== '1') return config;
  return {
    ...config,
    plugins: config.plugins.map((p) => (p === 'expo-router' ? ['expo-router', { asyncRoutes: false }] : p)),
  };
};
