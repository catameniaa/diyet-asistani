/* Web dosyalarını kabuğun www/ klasörüne kopyalar (npx cap sync bunu iOS
   projesine taşır).

   Neden kopya: Capacitor webDir olarak bir klasör ister; deponun kökü
   verilirse tools/, testler, kabuk/node_modules da uygulamanın içine girerdi.
   Derleme yok, dönüştürme yok: dosyalar olduğu gibi kopyalanır.

   Liste sw.js'teki ASSETS'ten okunur. Çevrimdışı önbelleğe giren her dosya
   uygulamaya da girer; yeni dosya eklerken CLAUDE.md'deki dört adım bu
   kopyayı da kapsar. index.html'deki bir betik ASSETS'te yoksa durulur:
   kabukta o dosya eksik kalır ve ekran boş açılırdı. */
import { readFileSync, mkdirSync, copyFileSync, rmSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const KABUK = dirname(fileURLToPath(import.meta.url));
const KOK = resolve(KABUK, '..');
const HEDEF = join(KABUK, 'www');

const sw = readFileSync(join(KOK, 'sw.js'), 'utf8');
const m = /const ASSETS = \[([\s\S]*?)\];/.exec(sw);
if (!m) { console.error('sw.js içinde ASSETS bulunamadı'); process.exit(1); }
const varliklar = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]).filter((p) => p !== './');

const html = readFileSync(join(KOK, 'index.html'), 'utf8');
const betikler = [...html.matchAll(/<script src="([^"]+)"/g)].map((x) => x[1]);
const eksik = betikler.filter((b) => !varliklar.includes(b));
if (eksik.length) { console.error('index.html betiği sw.js ASSETS içinde yok: ' + eksik.join(', ')); process.exit(1); }

/* sablonlar/ (Numbers şablonu) önbelleğe girmiyor ama Ayarlar'dan paylaşılıyor */
const ekKlasor = ['sablonlar'];
const ekler = ekKlasor.filter((k) => existsSync(join(KOK, k))).flatMap((k) =>
  readdirSync(join(KOK, k)).filter((f) => statSync(join(KOK, k, f)).isFile()).map((f) => k + '/' + f));

rmSync(HEDEF, { recursive: true, force: true });
let n = 0;
for (const p of varliklar.concat(ekler)) {
  const kaynak = join(KOK, p);
  if (!existsSync(kaynak)) { console.error('Dosya yok: ' + p); process.exit(1); }
  mkdirSync(dirname(join(HEDEF, p)), { recursive: true });
  copyFileSync(kaynak, join(HEDEF, p));
  n++;
}
console.log(n + ' dosya www/ klasörüne kopyalandı.');

/* Simge ve açılış görseli iOS projesine. Capacitor'un hazır şablonu kendi
   logosunu gösteriyor; elle kopyalamak her "cap add" sonrası unutuluyordu.
   Dosya adları şablonun Contents.json'ından okunur: şablon sürümden sürüme
   adları değiştirse de doğru dosyanın üstüne yazılır. Görseller
   tools/simge_uret.py ile üretilir. ios/ yoksa (cap add öncesi) atlanır. */
const XC = join(KABUK, 'ios', 'App', 'App', 'Assets.xcassets');
function yerlestir(klasor, kaynak, uygun) {
  const dizin = join(XC, klasor), cj = join(dizin, 'Contents.json');
  const sonuc = { konan: 0, kalan: [] };
  if (!existsSync(cj)) return sonuc;
  for (const g of JSON.parse(readFileSync(cj, 'utf8')).images || []) {
    if (!g.filename) continue;
    if (uygun(g)) { copyFileSync(join(KOK, kaynak), join(dizin, g.filename)); sonuc.konan++; } else sonuc.kalan.push(g.filename);
  }
  return sonuc;
}
if (existsSync(XC)) {
  const simge = yerlestir('AppIcon.appiconset', 'icons/icon-1024.png', (g) => g.size === '1024x1024');
  const acilis = yerlestir('Splash.imageset', 'icons/acilis-2732.png', () => true);
  console.log('iOS: ' + simge.konan + ' simge, ' + acilis.konan + ' açılış görseli yerleştirildi.');
  /* Eski şablonlar her boy için ayrı simge ister; o boyları burada
     küçültecek araç yok (derleme adımı yok). Xcode'da AppIcon'u
     "Single Size" yapmak yeterli. */
  if (simge.kalan.length) console.warn('Uyarı: 1024 px dışındaki simgeler değişmedi (' + simge.kalan.join(', ') + '). Xcode → AppIcon → "Single Size" seçin.');
} else {
  console.log('iOS projesi yok: simge yerleştirilmedi ("npx cap add ios" sonrası yeniden çalıştırın).');
}
