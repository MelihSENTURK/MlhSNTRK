// Önizleme derlemesini (dist-demo) tek bir HTML dosyasına çevirir: JS satır içine, görseller data: adresine.
// Kullanım: node scripts/standalone.mjs <dist-klasörü> <çıktı.html>
import { readFile, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

const [dist = 'dist-demo', out = 'saha-takip-onizleme.html'] = process.argv.slice(2);
let html = await readFile(join(dist, 'index.html'), 'utf8');
const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };

async function inlineAssets(js) {
  const urls = [...new Set(js.match(/\/assets\/[^"'\s)]+\.(png|jpg|ttf)/g) ?? [])];
  for (const u of urls) {
    try {
      const b = await readFile(join(dist, u));
      js = js.split(`"${u}"`).join(`"data:${mime[extname(u)]};base64,${b.toString('base64')}"`);
    } catch {}
  }
  return js;
}

const scripts = [...html.matchAll(/<script src="([^"]+)"[^>]*><\/script>/g)];
for (const [tag, src] of scripts) {
  const js = await inlineAssets(await readFile(join(dist, src), 'utf8'));
  html = html.replace(tag, () => `<script>${js.replace(/<\/script/gi, '<\\/script')}</script>`);
}
// Sayfa hangi adreste açılırsa açılsın uygulama giriş ekranından başlasın
const pre = `<script>window.__SAHA_STANDALONE__=1;try{history.replaceState(null,'','/')}catch(e){}</script>`;
// Geniş ekranda telefon genişliğinde göster
const css = `<style>@media (min-width:500px){body{background:#d9dde2}#root{max-width:430px;margin:0 auto;box-shadow:0 0 24px rgba(0,0,0,.15)}}</style>`;
html = html.replace('<head>', `<head>${pre}`).replace('</head>', `${css}</head>`).replace(/<link rel="icon"[^>]*>/, '');
await writeFile(out, html);
console.log(out, (html.length / 1e6).toFixed(2), 'MB');
