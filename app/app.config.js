// app.json'a ek: Firebase (google-services.json) varsa Android bildirimleri (FCM) için eklenir.
// Dosya GitHub Actions'ta GOOGLE_SERVICES_JSON sırrından yazılır; yoksa uygulama bildirimsiz derlenir.
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const file = path.join(__dirname, 'google-services.json');
  if (fs.existsSync(file)) config.android = { ...config.android, googleServicesFile: './google-services.json' };
  return config;
};
