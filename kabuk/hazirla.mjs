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
