/* Yerel (iOS) köprüsü — uygulama Capacitor kabuğunda çalışırken (kabuk/)

   Neden: App Store, bir web sitesini paketlemekten öteye geçmeyen
   uygulamayı reddediyor (Guideline 4.2). Kabukta titreşim, yerel bildirim
   ve sistem paylaşım sayfası kullanılır. Ayrıca WKWebView'de web
   yöntemlerinin bir kısmı çalışmıyor: window.print() hiçbir şey yapmıyor,
   <a download> dosya indirmiyor. PDF ve yedek bu uygulamanın temel
   çıktıları; kabukta bunlar eklentiyle yapılmazsa düğmeler ölü kalır.

   Derleme adımı yok: eklentiler npm'den içe aktarılmaz. Capacitor'ün
   yerel tarafı window.Capacitor'ü sayfaya kendisi koyar; eklentiye adıyla
   ulaşılır. Tarayıcıda (PWA) window.Capacitor yoktur; her şey eskisi gibi
   web yöntemleriyle çalışır ve bu dosya hiçbir şeyi değiştirmez.

   Gizlilik: bildirim metninde danışan adı YOK. Kilit ekranında herkes
   görür; sağlık verisi (KVKK). Yalnız sayı yazılır.

   İzleme (App Tracking Transparency) bilerek yok: uygulama veri toplamıyor,
   cihaz dışına bir şey göndermiyor. ATT izni istemek "izleme yapıyoruz"
   beyanı demektir. */
(function () {
  'use strict';

  const C = () => window.Capacitor;
  const yerelMi = () => { try { return !!(C() && C().isNativePlatform && C().isNativePlatform()); } catch (e) { return false; } };
  const onbellek = {};
  /* Eklenti kabukta kuruluysa nesnesi, değilse null. registerPlugin her
     çağrıda yeni vekil üretmesin diye önbellekte tutulur. */
  function eklenti(ad) {
    if (!yerelMi()) return null;
    if (ad in onbellek) return onbellek[ad];
    let p = null;
    try {
      const c = C();
      if (!c.isPluginAvailable || c.isPluginAvailable(ad)) p = (c.Plugins && c.Plugins[ad]) || (c.registerPlugin ? c.registerPlugin(ad) : null);
    } catch (e) { p = null; }
    return (onbellek[ad] = p);
  }
  const ui = () => DA.state().ui;

  /* ---- titreşim ----
     Seçimde hafif dokunuş, silmede uyarı. Her dokunuşta titreşim yorar;
     yalnız durum değiştiren hareketlerde. Ayarlardan kapatılır. */
  const DOKUN = {
    secim: ['impact', { style: 'LIGHT' }],
    hafif: ['impact', { style: 'LIGHT' }],
    orta: ['impact', { style: 'MEDIUM' }],
    basari: ['notification', { type: 'SUCCESS' }],
    uyari: ['notification', { type: 'WARNING' }],
    hata: ['notification', { type: 'ERROR' }]
  };
  function dokun(tur) {
    const H = eklenti('Haptics'), d = DOKUN[tur];
    if (!H || !d || ui().titresim === false) return;
    try { const r = H[d[0]](d[1]); if (r && r.catch) r.catch(() => {}); } catch (e) { /* titreşim olmazsa iş sürer */ }
  }

  /* ---- paylaşım ve dosya ----
     Metin: Share eklentisi. Dosya: önce Filesystem ile önbellek klasörüne
     yazılır, sonra paylaşım sayfasına dosya adresiyle verilir ("Dosyalara
     Kaydet", AirDrop, WhatsApp). İptal, web'deki gibi AbortError döner;
     mevcut kod iptali hata saymıyor. */
  const iptalMi = (e) => /cancel/i.test(String((e && (e.message || e.code)) || ''));
  const iptal = () => { const e = new Error('Paylaşım iptal edildi'); e.name = 'AbortError'; return e; };
  function base64(b) {
    return new Promise((ok, hata) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
      r.onerror = () => hata(r.error);
      r.readAsDataURL(b);
    });
  }
  /* Dosya adı önbellek klasöründe yol olarak kullanılır: dizin ayıracı ve
     denetim karakteri olmasın. */
  /* Yalnız noktadan oluşan ad ("." / "..") dizin anlamına gelir; kesme
     kod noktasıyla yapılır: slice emojiyi ortadan bölüp yarım vekil
     karakter bırakıyordu. */
  const guvenliAd = (ad) => {
    const a = Array.from(String(ad || 'dosya').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')).slice(0, 120).join('');
    return /^\.*$/.test(a) ? 'dosya' : a;
  };
  /* Paylaşılan dosyalar önbellekte ayrı klasörde durur ve paylaşımdan sonra
     silinir: düz yedek (tüm danışanlar) kilit kurulu olsa bile şifresiz
     kalıyordu; silinen danışan da bu dosyalarda yaşıyordu. */
  const PAYLASIM = 'paylasim';
  async function dosyaYaz(blob, ad) {
    const F = eklenti('Filesystem');
    if (!F) throw new Error('Dosya eklentisi yok');
    const yol = PAYLASIM + '/' + guvenliAd(ad);
    const r = await F.writeFile({ path: yol, data: await base64(blob), directory: 'CACHE', recursive: true });
    return { uri: r.uri, yol };
  }
  async function paylas(d) {
    const S = eklenti('Share');
    if (!S) throw new Error('Paylaşım eklentisi yok');
    const o = { title: d.title || '', dialogTitle: d.title || 'Paylaş' };
    if (d.text) o.text = d.text;
    if (d.url) o.url = d.url;
    const yazilan = d.files && d.files.length ? await Promise.all(Array.from(d.files).map((f) => dosyaYaz(f, f.name))) : [];
    if (yazilan.length) o.files = yazilan.map((x) => x.uri);
    try { await S.share(o); } catch (e) { if (iptalMi(e)) throw iptal(); throw e; }
    finally {
      /* paylaşım sayfası kapanınca hedef uygulama dosyayı almış olur */
      const F = eklenti('Filesystem');
      if (F && F.deleteFile) for (const x of yazilan) { try { await F.deleteFile({ path: x.yol, directory: 'CACHE' }); } catch (e) { /* açılışta süpürülür */ } }
    }
  }
  const dosyaPaylas = (blob, ad) => paylas({ title: ad, files: [new File([blob], ad, { type: blob.type || 'application/octet-stream' })] });

  /* ---- yazdırma ----
     WKWebView'de window.print() yok sayılıyor. Printer eklentisi sayfanın
     o anki görünümünü (print CSS'iyle) iOS yazdırma sayfasına verir;
     oradan "PDF olarak kaydet" de seçilir. */
  function yazdir() {
    const P = eklenti('Printer');
    if (!P || !P.printWebView) { DA.toast('Yazdırma bu sürümde kullanılamıyor'); return; }
    const r = P.printWebView({ name: document.title || 'Diyet Asistanı' });
    if (r && r.catch) r.catch((e) => { if (!iptalMi(e)) DA.toast('Yazdırılamadı'); });
  }

  /* ---- durum çubuğu: tema koyuysa açık yazı ---- */
  function durumCubugu() {
    const B = eklenti('StatusBar');
    if (!B) return;
    const koyu = document.documentElement.getAttribute('data-theme') === 'dark' ||
      (!document.documentElement.getAttribute('data-theme') && window.matchMedia && matchMedia('(prefers-color-scheme:dark)').matches);
    try { const r = B.setStyle({ style: koyu ? 'DARK' : 'LIGHT' }); if (r && r.catch) r.catch(() => {}); } catch (e) { /* yok sayılır */ }
  }

  /* ---- takip hatırlatma bildirimi ----
     Her danışanın bir sonraki takip günü (son ölçüm + takip aralığı).
     Aynı güne düşenler tek bildirimde sayılır. Kimlik = YYYYAAGG (32 bit
     tamsayıya sığar; Android de ister); yeniden planlamada yalnız bu
     aralıktaki kimlikler iptal edilir. iOS en çok 64 bekleyen bildirim
     tutar: en yakın 30 gün. */
  const KIMLIK_ALT = 20000000, KIMLIK_UST = 29999999, EN_COK = 30;
  const SAAT_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const ayar = () => { const b = ui().bildirim; return b && typeof b === 'object' ? b : {}; };
  function takipGunleri() {
    const say = {};
    (DA.state().clients || []).forEach((c) => {
      const t = DA.takipTarihi ? DA.takipTarihi(c) : null;
      if (t) say[t] = (say[t] || 0) + 1;
    });
    return say;
  }
  function planlar(simdi) {
    const saat = SAAT_RE.test(ayar().saat || '') ? ayar().saat : '09:00', [h, dk] = saat.split(':').map(Number);
    const gun = takipGunleri();
    return Object.keys(gun).sort().map((t) => {
      const p = t.split('-').map(Number), an = new Date(p[0], p[1] - 1, p[2], h, dk, 0, 0);
      return { id: p[0] * 10000 + p[1] * 100 + p[2], at: an, n: gun[t] };
    }).filter((x) => x.at.getTime() > simdi).slice(0, EN_COK).map((x) => ({
      id: x.id,
      title: 'Takip günü',
      body: x.n === 1 ? 'Bugün 1 danışanın takip günü.' : 'Bugün ' + x.n + ' danışanın takip günü.',
      schedule: { at: x.at, allowWhileIdle: true }
    }));
  }
  async function bekleyenleriSil(L) {
    const p = await L.getPending();
    const ids = ((p && p.notifications) || []).map((n) => Number(n.id)).filter((id) => id >= KIMLIK_ALT && id <= KIMLIK_UST);
    if (ids.length) await L.cancel({ notifications: ids.map((id) => ({ id })) });
  }
  let _plan = Promise.resolve();
  /* Kilitliyken bellekteki durum boş: planlayıcı önce bekleyenleri iptal
     edip sonra "takip kapalı" görüp çıkıyordu; kilit kurulu her soğuk
     açılışta hatırlatmalar siliniyordu. Kilitliyken dokunulmaz; kilit
     açılınca (kur() içinde) yeniden planlanır. */
  const kilitli = () => { const K = DA._kasa || {}; return !!(K.zarf && !K.yazici); };
  /* Sıraya alınır: art arda iki çağrı iptal/planla adımlarını karıştırmasın */
  function bildirimPlanla() {
    _plan = _plan.then(async () => {
      const L = eklenti('LocalNotifications');
      if (!L || kilitli()) return 0;
      try {
        await bekleyenleriSil(L);
        if (!ayar().takip) return 0;
        const izin = await L.checkPermissions();
        if (!izin || izin.display !== 'granted') return 0;
        const n = planlar(Date.now());
        if (n.length) await L.schedule({ notifications: n });
        return n.length;
      } catch (e) { return 0; }
    });
    return _plan;
  }
  /* İzin bağlamında istenir: kullanıcı hatırlatmayı açınca. Uygulama
     açılışında izin sormak (bağlamsız) App Review'da da kötü karşılanıyor. */
  async function takipAc(ac) {
    const L = eklenti('LocalNotifications'), U = ui();
    if (!L) return false;
    const b = (U.bildirim = Object.assign({ saat: '09:00' }, ayar()));
    if (ac) {
      let izin = null;
      try { izin = await L.requestPermissions(); } catch (e) { izin = null; }
      if (!izin || izin.display !== 'granted') {
        b.takip = false; DA.save();
        DA.toast('Bildirim izni verilmedi; iPhone Ayarlar → Diyet Asistanı → Bildirimler');
        return false;
      }
    }
    b.takip = !!ac; DA.save();
    await bildirimPlanla();
    return true;
  }

  /* ---- ayarlar kartı (yalnız kabukta) ---- */
  function ayarKarti() {
    if (!yerelMi()) return '';
    const U = ui(), b = ayar(), titresim = U.titresim !== false;
    const seg = (ad, deger, secenek) => '<div class="seg">' + secenek.map((s) => '<label><input type="radio" name="' + ad + '" value="' + s[0] + '" data-change="yerelAyar"' +
      (String(deger) === s[0] ? ' checked' : '') + '><span>' + s[1] + '</span></label>').join('') + '</div>';
    const saatler = [];
    for (let h = 6; h <= 22; h++) saatler.push((h < 10 ? '0' : '') + h + ':00');
    const saat = SAAT_RE.test(b.saat || '') ? b.saat : '09:00';
    return '<div class="sect">Uygulama</div><div class="card" id="yerelAyar">' +
      /* radiogroup: label içinde label geçersizdi, grup adı ilk seçeneğe bağlanıyordu */
      (eklenti('Haptics') ? '<div class="fld" role="radiogroup" aria-labelledby="titresimEt"><span id="titresimEt">Titreşim</span>' +
        seg('titresim', titresim, [['true', 'Açık'], ['false', 'Kapalı']]) + '</div>' : '') +
      (eklenti('LocalNotifications') ? '<div class="fld" role="radiogroup" aria-labelledby="takipEt"><span id="takipEt">Takip hatırlatması</span>' +
        seg('takip', !!b.takip, [['false', 'Kapalı'], ['true', 'Açık']]) + '</div>' +
        (b.takip ? '<label class="fld"><span>Bildirim saati</span><select name="saat" data-change="yerelAyar">' + saatler.map((s) =>
          '<option' + (s === saat ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></label>' : '') +
        '<p class="muted tiny" style="margin:0">Danışanın takip günü (son ölçüm + takip aralığı) gelince bildirim. Kilit ekranında görüneceği için ' +
        'bildirimde ad yazmaz, yalnız sayı.</p>' : '') + '</div>';
  }
  DA.live.yerelAyar = (el) => {
    const U = ui();
    if (el.name === 'titresim') { U.titresim = el.value === 'true'; DA.save(); if (U.titresim) dokun('secim'); return; }
    if (el.name === 'takip') { takipAc(el.value === 'true').then(() => DA.render(true)); return; }
    if (el.name === 'saat' && SAAT_RE.test(el.value)) { U.bildirim = Object.assign({}, ayar(), { saat: el.value }); DA.save(); bildirimPlanla(); }
  };

  /* ---- kabukta açılışta kurulanlar ---- */
  function kur() {
    if (!yerelMi()) return;
    document.documentElement.classList.add('yerel');
    /* App Store 1.4.2: ilaç dozu hesaplayıcıları yalnız üretici, hastane,
       üniversite, eczane ya da onaylı kuruluş kaynaklıysa kabul ediliyor.
       İnsülin (KH sayımı: İ:KH, düzeltme faktörü, öğün bolusu) ve GIR
       (dekstroz infüzyonu) mağaza sürümünden çıkar; web sürümünde kalır.
       Takviye bilgileri (sporcu, yeniden besleme) hesaplayıcı değil,
       kaynaklı başvuru tablosu: kullanıcı kararıyla duruyor. */
    DA.MAGAZA_DISI = ['khsayim', 'gir'];
    for (let i = DA.calcs.length - 1; i >= 0; i--) if (DA.MAGAZA_DISI.indexOf(DA.calcs[i].id) >= 0) DA.calcs.splice(i, 1);
    /* Web Share API'nin yerine eklenti: dosya paylaşan mevcut kod (yedek,
       ilerleme kartı) değişmeden çalışsın */
    if (eklenti('Share')) {
      try {
        Object.defineProperty(navigator, 'share', { configurable: true, value: (d) => paylas(d || {}) });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: (d) => !!d && (!d.files || !!eklenti('Filesystem')) });
      } catch (e) { /* tanımlanamazsa web yolu kalır */ }
    }
    try { window.print = yazdir; } catch (e) { /* yok sayılır */ }
    /* <a download>: dokunulan (Numbers şablonu) da programla tıklanan (ham
       kayıt, ilerleme PNG'si) de buradan geçer: a.click() da olay yolunu
       izler. Engellenmezse WKWebView dosyaya gidip uygulamadan çıkar. */
    const indir = (a) => fetch(a.href).then((r) => r.blob()).then((b) => dosyaPaylas(b, a.getAttribute('download') || a.href.split('/').pop()))
      .catch((e) => { if (!e || e.name !== 'AbortError') DA.toast('Dosya paylaşılamadı'); });
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[download]');
      if (a) { e.preventDefault(); indir(a); }
    }, true);
    /* titreşim: seçim değiştiren denetimler ve form gönderimi */
    document.addEventListener('click', (e) => {
      const t = e.target.closest && e.target.closest('.chip,.seg button,.stepper button,.fab,.hizli');
      if (t) dokun(t.matches('.fab,.hizli') ? 'hafif' : 'secim');
    });
    document.addEventListener('change', (e) => { if (e.target.matches && e.target.matches('.seg input')) dokun('secim'); });
    document.addEventListener('submit', (e) => { if (e.target.closest && e.target.closest('[data-form]')) dokun('hafif'); });
    const sil = DA.silGeriAl;
    DA.silGeriAl = function () { dokun('uyari'); return sil.apply(this, arguments); };
    const tema = DA.applyTheme;
    DA.applyTheme = function () { const r = tema.apply(this, arguments); durumCubugu(); return r; };
    durumCubugu();
    /* Bildirime dokununca ana sayfa (takip listesi orada) */
    const L = eklenti('LocalNotifications');
    if (L && L.addListener) { try { L.addListener('localNotificationActionPerformed', () => DA.go('ana')); } catch (e) { /* yok sayılır */ } }
    /* Takip günleri ölçüm girildikçe değişir: uygulama arka plana geçerken
       ve açılışta yeniden planlanır */
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') bildirimPlanla(); });
    /* Kilit açılınca durum _durumAta ile gelir, kasa hemen ardından açık
       sayılır; planlama bir sonraki mikro görevde. */
    const ata = DA._durumAta;
    if (ata) DA._durumAta = function () { const r = ata.apply(this, arguments); Promise.resolve().then(bildirimPlanla); return r; };
    /* Önceki oturumda silinemeyen paylaşım dosyaları */
    const F = eklenti('Filesystem');
    if (F && F.rmdir) F.rmdir({ path: PAYLASIM, directory: 'CACHE', recursive: true }).catch(() => {});
    bildirimPlanla();
  }

  DA.yerel = { yerelMi, eklenti, dokun, paylas, dosyaPaylas, yazdir, bildirimPlanla, planlar, takipAc, ayarKarti, kur, guvenliAd };
  kur();
})();
