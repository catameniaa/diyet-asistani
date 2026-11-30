/* Diyet Asistanı — çekirdek: veri deposu, yardımcılar, yönlendirici */
(function () {
  'use strict';
  const DA = (window.DA = { views: {}, actions: {}, forms: {}, live: {}, data: {}, calcs: [] });
  const KEY = 'dyt.v1';

  const defaults = () => ({
    v: 1, clients: [], menus: [], listeler: [], esdegerler: [], ogunSablon: [], journal: [], customFoods: [], customCards: [],
    cardProgress: {}, targets: { kcal: 2000, p: 100, c: 250, f: 67 }, profile: {}, ui: {}
  });
  let state;
  /* Kayıt okunamazsa (bozuk ya da yarım yazılmış JSON) ham metnin üzerine YAZMAYIZ.
     Boş durumla açılıp ilk kayıtta veriyi silmek, kurtarılabilir bir kaydı yok eder.
     Bunun yerine kaydetme kilitlenir; kullanıcı ham metni indirip karar verene kadar
     diskteki veri olduğu gibi durur. */
  let _kilit = '', _ham = '';

  /* ---- dışarıdan gelen verinin denetimi ----
     Kayıt kimlikleri HTML özniteliklerine (href="#/danisan/…", data-id="…")
     doğrudan yazılıyor. Uygulamanın ürettiği kimlikler güvenli ([a-z0-9]) ama
     yedek dosyası dışarıdan gelebilir: kimliğine " onmouseover=… eklenmiş bir
     kayıt danışan, menü ve staj listelerine öznitelik enjekte ediyordu.
     Kimlikler güvenli karakterlere indirgenir; aynı ham kimlik her yerde aynı
     sonuca indiği için kayıtlar arası bağlar (menüdeki besin → eklenen besin)
     korunur. Favori ve son açılan bağlantılar yalnız uygulama içi rota
     olabilir: "javascript:" adresi HTML kaçırmayla engellenmez.
     Denetim üç girişte çalışır: depodan okuma, yedeği üzerine yazma, birleştirme. */
  const KIMLIK = /^[\w-]+$/;
  const ROTA = /^#\/[\w\/?=&%.-]*$/;
  function kimlik(x) {
    const s = x == null ? '' : String(x);
    if (KIMLIK.test(s)) return s;
    const t = s.replace(/[^\w-]/g, '_');
    return t || (Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  }
  const nesneMi = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  /* Dizi olması gereken alan: dizi değilse boş dizi; içindeki nesne olmayanlar atılır. */
  const nesneDizisi = (a) => (Array.isArray(a) ? a.filter(nesneMi) : []);
  const metin = (x) => (x == null ? '' : String(x));

  /* Kaydın şekli de denetlenir. Yapısal taramada tek bir bozuk alan (eski
     sürümden kalan, elle düzenlenmiş ya da yarım içe aktarılmış yedek) ana
     ekranları kilitliyordu: tarihsiz tek bir ölçüm ana sayfayı, danışan
     listesini ve raporu "Bir şeyler ters gitti"ye düşürüyordu; öğünsüz bir
     menü menü listesini, "top" alanı olmayan eski bir plan danışan dosyasını
     çökertiyordu. 94 alan × 5 bozulma biçiminde 26 çökme bulundu. */
  function danisanDenetle(c) {
    c.id = kimlik(c.id);
    c.name = metin(c.name);
    c.tags = Array.isArray(c.tags) ? c.tags.map(metin) : [];
    ['meas', 'calcs', 'lab', 'pes', 'gorusme', 'reds'].forEach((k) => {
      c[k] = nesneDizisi(c[k]);
      c[k].forEach((x) => { x.id = kimlik(x.id); });
    });
    c.meas.forEach((m) => { m.d = metin(m.d); });
    /* Takip aralığı gün sayısı (0 = hatırlatma yok). Yedekten metin olarak
       gelirse ana sayfaya kaçırılmadan basılıyor, tarih hesabında metin
       birleştirmesi yapıyordu. */
    if (c.aralik != null) {
      const a = typeof c.aralik === 'number' ? c.aralik : (/^\d+$/.test(String(c.aralik)) ? Number(c.aralik) : NaN);
      if (Number.isInteger(a) && a >= 0 && a <= 365) c.aralik = a; else delete c.aralik;
    }
    /* Danışan dosyası (js/dosya.js): ekrana basılan metin alanları */
    c.lab.forEach((x) => { x.d = metin(x.d); x.ad = metin(x.ad); x.birim = metin(x.birim);
      if (!(typeof x.deger === 'number' && isFinite(x.deger))) x.deger = typeof x.deger === 'string' ? x.deger : ''; });
    c.pes.forEach((x) => { x.d = metin(x.d); x.p = metin(x.p); x.e = metin(x.e); x.s = metin(x.s); x.cozuldu = x.cozuldu === true; });
    c.gorusme.forEach((x) => { x.d = metin(x.d); x.t = metin(x.t); });
    /* Sporcu takibi (js/sportakip.js): RED-S kayıtları ve haftalık KH planı */
    c.reds.forEach((x) => { x.d = metin(x.d); x.not = metin(x.not); x.b = Array.isArray(x.b) ? x.b.filter((k) => typeof k === 'string') : []; });
    if (c.sporKh != null && !(nesneMi(c.sporKh) && nesneMi(c.sporKh.v))) delete c.sporKh;
    else if (c.sporKh) c.sporKh.d = metin(c.sporKh.d);
    if (c.dosya != null) {
      if (!nesneMi(c.dosya)) c.dosya = {};
      Object.keys(c.dosya).forEach((k) => { c.dosya[k] = metin(c.dosya[k]); });
    }
    if (c.plan != null) {
      if (!nesneMi(c.plan)) delete c.plan;
      else ['hedef', 'ex', 'meal', 'top'].forEach((k) => { if (!nesneMi(c.plan[k])) c.plan[k] = {}; });
    }
  }
  function menuDenetle(m) {
    m.id = kimlik(m.id);
    m.title = metin(m.title);
    m.c = m.c ? kimlik(m.c) : '';
    m.tur = m.tur === 'geri' ? 'geri' : '';
    if (!nesneMi(m.meals)) m.meals = {};
    Object.keys(m.meals).forEach((k) => {
      m.meals[k] = nesneDizisi(m.meals[k]);
      m.meals[k].forEach((it) => {
        if (it.id != null) it.id = kimlik(it.id);
        /* Veri bankası besininin makro anlık görüntüsü (js/bls.js): toplamlara
           doğrudan girer, yalnız eksi olmayan sayı alanları kalır. */
        if (it.s != null) {
          if (!nesneMi(it.s)) delete it.s;
          else Object.keys(it.s).forEach((a) => { if (['kcal', 'p', 'c', 'f', 'fib'].indexOf(a) < 0 || !sayiMi(it.s[a]) || it.s[a] < 0) delete it.s[a]; });
        }
      });
    });
  }
  /* Diyet listesi: öğün anahtarları ve satırlar ekrana ve kâğıda doğrudan
     yazılır; sayı olması gereken alan sayı değilse 1 (çarpan) ya da 0 olur. */
  const sayiMi = (x) => typeof x === 'number' && isFinite(x);
  function degisimDenetle(d) {
    if (!nesneMi(d)) return {};
    Object.keys(d).forEach((k) => { if (!sayiMi(d[k]) || d[k] < 0) delete d[k]; });
    return d;
  }
  function listeDenetle(l) {
    l.id = kimlik(l.id);
    l.ad = metin(l.ad);
    l.not = metin(l.not);
    l.d = metin(l.d);
    l.c = l.c ? kimlik(l.c) : '';
    l.ex = degisimDenetle(l.ex);
    /* Haftalık listenin günü: ortak hafta kimliği + 0–6 gün sırası */
    if (l.hafta) { l.hafta = kimlik(l.hafta); if (!(Number.isInteger(l.gun) && l.gun >= 0 && l.gun <= 6)) l.gun = 0; }
    else { delete l.hafta; delete l.gun; }
    if (!nesneMi(l.ayar)) l.ayar = {};
    ['meal', 'ogun'].forEach((k) => { if (!nesneMi(l[k])) l[k] = {}; });
    Object.keys(l.meal).forEach((k) => { l.meal[k] = degisimDenetle(l.meal[k]); });
    Object.keys(l.ogun).forEach((k) => {
      l.ogun[k] = nesneDizisi(l.ogun[k]);
      l.ogun[k].forEach((x) => {
        x.id = kimlik(x.id); x.t = metin(x.t); x.d = degisimDenetle(x.d);
        if (!sayiMi(x.n) || x.n <= 0) x.n = 1;
      });
    });
  }
  /* Öğün şablonu: ad ekrana basılır, besinler menü öğesiyle aynı biçimde */
  function sablonDenetle(s) {
    s.id = kimlik(s.id); s.ad = metin(s.ad);
    s.items = nesneDizisi(s.items);
    s.items.forEach((it) => { if (it.id != null) it.id = kimlik(it.id); });
  }
  function esdegerDenetle(e) {
    e.id = kimlik(e.id); e.t = metin(e.t); e.d = degisimDenetle(e.d);
  }
  DA.veriDenetle = (o) => {
    if (!nesneMi(o)) return {};
    ['clients', 'menus', 'listeler', 'esdegerler', 'ogunSablon', 'journal', 'customFoods', 'customCards'].forEach((k) => {
      /* dizi değilse (null dahil) silinir; varsayılan boş liste gelir */
      if (!Array.isArray(o[k])) { delete o[k]; return; }
      o[k] = nesneDizisi(o[k]);
    });
    (o.clients || []).forEach(danisanDenetle);
    (o.menus || []).forEach(menuDenetle);
    (o.listeler || []).forEach(listeDenetle);
    (o.esdegerler || []).forEach(esdegerDenetle);
    (o.ogunSablon || []).forEach(sablonDenetle);
    ['journal', 'customFoods', 'customCards'].forEach((k) => (o[k] || []).forEach((x) => { x.id = kimlik(x.id); }));
    ['cardProgress', 'targets', 'profile', 'ui'].forEach((k) => { if (o[k] != null && !nesneMi(o[k])) delete o[k]; });
    const ui = o.ui;
    if (ui) {
      ['fav', 'recent'].forEach((k) => {
        if (ui[k] == null) return;
        ui[k] = nesneDizisi(ui[k]).filter((x) => typeof x.h === 'string' && ROTA.test(x.h));
      });
      if (ui.exClient != null) ui.exClient = kimlik(ui.exClient);
      /* Çıktı bölümleri: yalnız "kapalı" (false) kayıtları anlamlıdır */
      /* Menü taslağı ayarı: yapısı bozuksa silinir, taslak varsayılandan kurulur */
      if (ui.toplu != null) {
        if (!nesneMi(ui.toplu)) delete ui.toplu;
        else {
          const t = ui.toplu;
          if (!(typeof t.ay === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(t.ay))) delete t.ay;
          if (t.mevsim !== 'kis' && t.mevsim !== 'yaz') delete t.mevsim;
          if (!(Number.isInteger(t.tohum) && t.tohum >= 0)) delete t.tohum;
          if (!nesneMi(t.degis)) t.degis = {};
          Object.keys(t.degis).forEach((k) => {
            if (!/^\d{4}-\d{2}-\d{2}\|(sabah|ogle|aksam)\|[0-9]$/.test(k) || typeof t.degis[k] !== 'string') delete t.degis[k];
          });
        }
      }
      if (ui.yazi != null && !['normal', 'buyuk', 'cokbuyuk', 'sistem'].includes(ui.yazi)) delete ui.yazi;
      /* yerel uygulama ayarları (js/yerel.js) */
      if (ui.titresim != null && typeof ui.titresim !== 'boolean') delete ui.titresim;
      if (ui.bildirim != null) {
        if (!nesneMi(ui.bildirim)) delete ui.bildirim;
        else {
          if (typeof ui.bildirim.takip !== 'boolean') delete ui.bildirim.takip;
          if (typeof ui.bildirim.saat !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(ui.bildirim.saat)) delete ui.bildirim.saat;
        }
      }
      if (ui.cikti != null) {
        if (!nesneMi(ui.cikti)) delete ui.cikti;
        else Object.keys(ui.cikti).forEach((t) => {
          const a = ui.cikti[t];
          if (!nesneMi(a)) { delete ui.cikti[t]; return; }
          Object.keys(a).forEach((k) => { if (a[k] !== false) delete a[k]; });
        });
      }
    }
    return o;
  };

  /* ---- kasa (uygulama kilidi, js/kasa.js) ----
     Kilit açıkken diskteki kayıt şifreli bir zarftır; açılışta çözülemez
     (parola gerekir), bu yüzden durum boş başlar ve kilit ekranı çizilir.
     zarf: diskteki şifreli kayıt (kilit kuruluysa dolu)
     yazici: kilit açıldığında kasa.js'in verdiği şifreleyip yazan işlev;
             null ise kasa KAPALI (kilitli) demektir ve diske yazılmaz. */
  const KASA = 'diyet-asistani-kasa';
  DA._kasa = { zarf: null, yazici: null, sifrele: null, coz: null };
  DA.depoAnahtari = KEY;
  /* Ham kayıt metnini belleğe alır. Açılışta localStorage aynasından
     eşzamanlı okunur (ilk çizim beklemesin); js/depo.js IndexedDB'deki
     birincil kayıt daha yeniyse onu bu işlevle yeniden yükler. */
  function yukle(raw) {
    DA._kasa.zarf = null; _kilit = ''; _ham = '';
    try {
      const ham = raw ? JSON.parse(raw) : null;
      if (ham && ham.format === KASA && ham.data && ham.anahtar) {
        DA._kasa.zarf = ham;
        state = defaults();
        /* Tema ve yazı boyutu şifresiz taşınır: kilit ekranı kullanıcının
           seçtiği temada ve yazı boyutunda açılsın (parola ekranı Normal boyda
           kalıyordu). Başka hiçbir alan zarfın dışında değil. */
        if (['auto', 'light', 'dark'].indexOf(ham.tema) >= 0) state.ui.theme = ham.tema;
        if (['buyuk', 'cokbuyuk', 'sistem'].indexOf(ham.yazi) >= 0) state.ui.yazi = ham.yazi;
      } else {
        state = Object.assign(defaults(), ham ? DA.veriDenetle(ham) : {});
      }
    } catch (e) {
      state = defaults();
      _ham = raw || '';
      _kilit = 'Kayıtlı veri okunamadı; bozuk olabilir. Üzerine yazmamak için kaydetme durduruldu.';
    }
  }
  let ilkKayit = null, okunamadi = false;
  try { ilkKayit = localStorage.getItem(KEY); } catch (e) { okunamadi = true; }
  if (okunamadi) { state = defaults(); _kilit = 'Tarayıcı depolaması okunamıyor.'; } else yukle(ilkKayit);
  DA._yukle = (raw) => { yukle(raw); if (DA.applyTheme) DA.applyTheme(); };

  DA.state = () => state;
  /* Kilit durumu: '' ise sorun yok. Ham metin kurtarma için saklanır. */
  DA.depoKilit = () => _kilit;
  DA.depoHam = () => _ham;
  /* Kullanıcı bilerek sıfırdan başlamayı seçerse kilit kalkar. */
  DA.depoKilitAc = () => { _kilit = ''; _ham = ''; DA.save(); };
  DA.save = () => {
    if (_kilit) return false;          /* bozuk kaydın üzerine yazma */
    const K = DA._kasa;
    if (K.zarf) {
      /* Kilitliyken bellekteki durum boştur; diske yazılsaydı şifreli kayıt
         boş bir kayıtla ezilir, bütün veri giderdi. */
      if (!K.yazici) return false;
      K.yazici(state);
      if (DA.depoAnlik) DA.depoAnlik();
      return true;
    }
    try {
      /* js/depo.js: localStorage aynası + IndexedDB birincil kayıt. Ayna dolsa
         bile birincil kayıt doğrulanmışsa kayıt sürer; ikisi de yoksa kilit. */
      const json = JSON.stringify(state);
      const ok = DA.depoYaz ? DA.depoYaz(json) : (localStorage.setItem(KEY, json), true);
      if (!ok) throw new Error('yazılamadı');
      if (DA.depoAnlik) DA.depoAnlik();   /* arka planda anlık kopya (js/depo.js) */
      return true;
    } catch (e) {
      _kilit = 'Kaydedilemedi: tarayıcı depolaması dolu ya da kapalı. Değişiklikler saklanmıyor.';
      if (DA.toast) DA.toast(_kilit);
      if (DA.render) setTimeout(() => DA.render(true), 0);
      return false;
    }
  };
  /* Kilit açılınca çözülen kayıt belleğe alınır; kilitlenince bellek
     boşaltılır. Diske yazmaz: yazma kasa.js'in işi. */
  DA._durumAta = (o) => { state = Object.assign(defaults(), DA.veriDenetle(o)); DA.applyTheme(); };
  DA.replaceState = (o) => { state = Object.assign(defaults(), DA.veriDenetle(o)); DA.save(); DA.applyTheme(); };

  /* ---- marka ---- */
  DA.APP = 'Diyet Asistanı';
  DA.dyt = () => (state.profile.dyt || '').trim() || 'Dyt. Can Bayramoğlu';

  /* Uygulama işareti: kâse + fide. Yollar tools/simge_uret.py'nin
     icons/isaret.svg'ye yazdıklarıyla aynı (simgeler de aynı sayılardan
     çiziliyor); test ikisini karşılaştırır, işaret değişirse betik yeniden
     çalıştırılıp buraya kopyalanır. Renk currentColor: antette antet rengini
     alır, gri tonlu yazıcıda tek ton basılır. */
  DA.ISARET = ['M21 51A29 29 0 0 0 79 51Z', 'M18.68 48.8H81.32V51H18.68Z', 'M49.2 42H50.8V49H49.2Z',
    'M50 42A17.27 17.27 -50 0 0 67.36 21.32A17.27 14.16 -50 0 0 50 42Z',
    'M50 45A11.25 11.25 -145 0 0 35.26 34.68A11.25 9.22 -145 0 0 50 45Z'];
  DA.isaret = () => '<svg class="isaret" viewBox="17 20 66 61" fill="currentColor" aria-hidden="true" focusable="false">' +
    DA.ISARET.map((d) => '<path d="' + d + '"/>').join('') + '</svg>';

  /* ---- tema: otomatik (sistem) / açık / koyu ---- */
  /* Yazdırma çıktılarının başındaki antet: işaret, ad-unvan ve iletişim
     satırı. Yalnız yazıdan oluşan antet her çıktıda aynı düz satırdı;
     işaret kâğıda kimlik veriyor (uygulama adı dipnotta zaten yazıyor). */
  DA.antet = () => {
    const p = state.profile || {};
    return '<div class="antet">' + DA.isaret() + '<div class="antet-yazi"><div class="ad">' + DA.esc(DA.dyt()) + '</div>' +
      (p.iletisim ? '<div class="il">' + DA.esc(p.iletisim) + '</div>' : '') + '</div></div>';
  };
  /* Yazdırma dipnotu: kim hazırladı, hangi tarihte, hangi uyarıyla.
     Tarih çıktıda önemli — danışanın elindeki kâğıdın hangi ölçüme ait
     olduğu aylar sonra ancak buradan anlaşılıyor. Sayfa numarasını
     tarayıcının kendi yazdırma altlığı yazar; CSS'ten üretilemiyor. */
  DA.dipnot = (uyari, kaynak) => '<div class="ft">' +
    (kaynak ? 'Kaynak: ' + DA.esc(kaynak) + '<br>' : '') +
    DA.esc(DA.dyt()) + ' · ' + DA.esc(DA.APP) + ' · ' + DA.esc(DA.fdate(DA.today())) +
    (uyari ? ' — ' + DA.esc(uyari) : '') + '</div>';

  /* ---- çıktı bölümleri ----
     Aynı rapor bazen danışana, bazen dosyaya ya da staj sorumlusuna gidiyor;
     ilaçlar, beslenme tanısı, kalori ve makrolar her kâğıtta istenmiyor.
     Bölümler çıktı türüne göre (danisan, menu, degisim) açılıp kapatılır ve
     seçim sonraki çıktılar için hatırlanır. Varsayılan açık: eski çıktılar
     değişmesin. Ayar kartı kâğıda basılmaz (noprint); metin paylaşımı da
     aynı seçime uyar ki PDF ile mesaj farklı şey söylemesin. */
  const ciktiAyar = (tur) => ((nesneMi(state.ui.cikti) ? state.ui.cikti : {})[tur]) || {};
  DA.cikti = {
    acik: (tur, k) => ciktiAyar(tur)[k] !== false,
    /* Düğmeler sarılır: yatay kaydırmada on beş bölümün çoğu görünmüyordu.
       bolumler: [[anahtar, etiket], …] — yalnız bu çıktıda içeriği olanlar */
    kutu: (chipler, ek) => '<div class="card noprint cikti-ayar"><div class="row between"><div class="small muted">Çıktıda göster</div>' +
      (ek || '') + '</div><div class="chips wrap mt-s">' + chipler + '</div></div>',
    panel(tur, bolumler) {
      if (!bolumler.length) return '';
      const kapali = bolumler.some((b) => !DA.cikti.acik(tur, b[0]));
      return DA.cikti.kutu(bolumler.map((b) => {
        const on = DA.cikti.acik(tur, b[0]);
        return '<button class="chip' + (on ? ' on' : '') + '" data-act="ciktiBolum" data-tur="' + tur + '" data-k="' + b[0] +
          '" aria-pressed="' + on + '">' + DA.esc(b[1]) + '</button>';
      }).join(''), kapali ? '<button class="btn ghost sm" data-act="ciktiHepsi" data-tur="' + tur + '">Tümünü göster</button>' : '');
    }
  };
  DA.actions.ciktiBolum = (el) => {
    const ui = state.ui, tur = el.dataset.tur, k = el.dataset.k;
    if (!nesneMi(ui.cikti)) ui.cikti = {};
    if (!nesneMi(ui.cikti[tur])) ui.cikti[tur] = {};
    if (DA.cikti.acik(tur, k)) ui.cikti[tur][k] = false; else delete ui.cikti[tur][k];
    DA.save(); DA.render(true);
  };
  DA.actions.ciktiHepsi = (el) => {
    if (nesneMi(state.ui.cikti)) delete state.ui.cikti[el.dataset.tur];
    DA.save(); DA.render(true);
  };

  DA.THEMES = [['auto', 'Otomatik'], ['light', 'Açık'], ['dark', 'Koyu']];
  /* Varsayılan KOYU (Kasım 2026, Dyt. Can Bayramoğlu'nun seçimi): tasarım
     koyu zemin için kuruldu. Elle seçilmiş "Otomatik" ya da "Açık" korunur;
     yalnız hiç seçim yapılmamışsa koyu açılır. */
  DA.theme = () => state.ui.theme || 'dark';
  DA.applyTheme = () => {
    const t = DA.theme(), root = document.documentElement;
    if (t === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', t);
    const dark = t === 'dark' || (t === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme:dark)').matches);
    const m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', dark ? '#0a0807' : '#f6f1ed');
    const y = DA.yazi();
    if (y === 'normal') root.removeAttribute('data-yazi'); else root.setAttribute('data-yazi', y);
  };
  DA.setTheme = (t) => { state.ui.theme = t; DA.save(); DA.applyTheme(); };
  /* Yazı boyutu: kök punto %100 / %112,5 / %125 ya da iOS Dinamik Yazı.
     Gözü yorulan ya da telefonu uzaktan okuyan kullanıcı için; tema
     uygulanırken birlikte uygulanır, açılışta da kayıttan gelir. */
  DA.YAZI = [['normal', 'Normal'], ['buyuk', 'Büyük'], ['cokbuyuk', 'Çok büyük'], ['sistem', 'Sistem']];
  DA.yazi = () => state.ui.yazi || 'normal';
  DA.setYazi = (y) => { state.ui.yazi = y; DA.save(); DA.applyTheme(); };
  DA.applyTheme();
  if (window.matchMedia) matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => { if (DA.theme() === 'auto') DA.applyTheme(); });

  /* ---- favoriler ve son kullanılanlar ---- */
  DA.favs = () => (state.ui.fav = state.ui.fav || []);
  DA.isFav = (h) => DA.favs().some((x) => x.h === h);
  DA.toggleFav = (h, t, ico) => {
    const f = DA.favs(), i = f.findIndex((x) => x.h === h);
    if (i >= 0) f.splice(i, 1); else f.unshift({ h, t, ico: ico || 'calc' });
    if (f.length > 12) f.length = 12;
    DA.save();
    return i < 0;
  };
  DA.recents = () => (state.ui.recent = state.ui.recent || []);
  /* Mağaza sürümünde bulunmayan hesaplayıcılar (js/yerel.js doldurur; web
     sürümünde boş). Favori ve son açılanlar kayıtta kalır, yalnız bu
     sürümde gösterilmez: aynı yedek web sürümüne dönünce yine çalışsın. */
  DA.MAGAZA_DISI = [];
  DA.rotaGizli = (h) => DA.MAGAZA_DISI.some((id) => new RegExp('^#/hesapla/' + id + '(\\?|$)').test(String(h || '')));

  /* ---- yardımcılar ---- */
  DA.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  DA.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  DA.num = (v) => { const n = parseFloat(String(v == null ? '' : v).trim().replace(',', '.')); return isFinite(n) ? n : NaN; };
  DA.fmt = (n, d) => (typeof n === 'number' && isFinite(n)) ? n.toLocaleString('tr-TR', { maximumFractionDigits: d == null ? 1 : d, useGrouping: false }) : '—';
  /* ---- sayı vurgusu ----
     Hesap sonuçları tek parça metindi: "1850 kcal/gün" tamamı aynı punto ve
     kalınlıkta yazılıyor, göz sayıyı birimin içinden ayıklamak zorunda
     kalıyordu. Burada baştaki sayı (varsa % işareti, eksi, aralık) ile
     arkasındaki birim ayrılır; birim küçük ve soluk yazılır.
     Sayıyla başlamayan değer ("Ciddi kayıp" gibi) olduğu gibi döner. */
  const SAYI_RE = /^([%‰]?\s*[-−+]?\d[\d.,]*(?:\s*[–—-]\s*[-−+]?\d[\d.,]*)?)\s*(.*)$/;
  /* Sayının yanına küçük ve soluk yazılan birim. */
  DA.birim = (u) => '<i class="vu">' + DA.esc(u) + '</i>';
  /* ---- halka gösterge ----
     Oran 0–1 arası yay; ortada değer ve etiket. Yay degradesi her halkada
     ayrı kimlikle: aynı sayfada iki halka aynı id'yi paylaşınca ikincisi
     birincinin degradesini (ya da hiçbirini) çiziyordu. Oran 1'i aşarsa yay
     dolu çizilir, aşım ortadaki metinde söylenir. */
  let _halkaNo = 0;
  /* o.yarim: referanstaki yarım daire gösterge (soldan sağa 180°). Yay
     uzunluğu yarım çevre, π·42; ucunda beyaz nokta. o.asim: hedef aşıldı,
     yay kırmızı (ortadaki metin de söyler). Degrade uçları --grad-a/b:
     açık temada --pri yazı için koyulaştırıldığından dolgu ondan ayrık. */
  DA.halka = (oran, orta, o) => {
    o = o || {};
    const r = 42, x = isFinite(oran) ? Math.max(0, Math.min(1, oran)) : 0;
    const id = 'hk' + (++_halkaNo);
    const degrade = '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" style="stop-color:var(--grad-b)"/><stop offset="1" style="stop-color:var(--grad-a)"/></linearGradient></defs>';
    const sinif = 'halka' + (o.yarim ? ' yarim' : '') + (o.asim ? ' asim' : '') + (o.sinif ? ' ' + o.sinif : '');
    let svg;
    if (o.yarim) {
      const boy = Math.PI * r, a = Math.PI * (1 - x);
      const ux = (50 + r * Math.cos(a)).toFixed(1), uy = (50 - r * Math.sin(a)).toFixed(1);
      const yol = 'M ' + (50 - r) + ' 50 A ' + r + ' ' + r + ' 0 0 1 ' + (50 + r) + ' 50';
      svg = '<svg viewBox="0 0 100 58" aria-hidden="true">' + degrade +
        '<path class="iz" d="' + yol + '" style="stroke-linecap:round"/>' +
        '<path class="yay" d="' + yol + '" stroke="url(#' + id + ')" stroke-dasharray="' + (boy * x).toFixed(1) + ' ' + boy.toFixed(1) + '"' +
          (x === 0 ? ' style="stroke-linecap:butt"' : '') + '/>' +
        (x > 0 ? '<circle class="uc" cx="' + ux + '" cy="' + uy + '" r="3.6"/>' : '') + '</svg>';
    } else {
      const cevre = 2 * Math.PI * r;
      svg = '<svg viewBox="0 0 100 100" aria-hidden="true">' + degrade +
        '<circle class="iz" cx="50" cy="50" r="' + r + '"/>' +
        '<circle class="yay" cx="50" cy="50" r="' + r + '" stroke="url(#' + id + ')" stroke-dasharray="' +
          (cevre * x).toFixed(1) + ' ' + cevre.toFixed(1) + '"' + (x === 0 ? ' style="stroke-linecap:butt"' : '') + '/></svg>';
    }
    return '<div class="' + sinif + '"' + (o.boyut ? ' style="--boyut:' + o.boyut + 'px' + (o.kalin ? ';--kalin:' + o.kalin : '') + '"' : '') +
      ' role="img" aria-label="' + DA.esc(o.etiket || '') + '">' + svg +
      '<div class="orta">' + (orta || '') + '</div></div>';
  };

  DA.sayiVurgu = (metin) => {
    const t = String(metin == null ? '' : metin).trim();
    const m = SAYI_RE.exec(t);
    if (!m) return DA.esc(t);
    /* birim yoksa sarmalamaya gerek yok */
    if (!m[2]) return DA.esc(m[1]);
    return DA.esc(m[1]) + '<i class="vu">' + DA.esc(m[2]) + '</i>';
  };

  /* Tarihe göre sıralama — tek yerden. Aynı sıralama beş dosyada ayrı ayrı
     a.d.localeCompare(b.d) olarak yazılmıştı; tarihsiz tek bir kayıt ana
     sayfayı, danışan listesini ve raporu çökertiyordu. Tarihsiz kayıt başa
     dizilir, nesne olmayan eleman atılır. */
  DA.tarihSirali = (dizi) => (Array.isArray(dizi) ? dizi : []).filter((x) => x && typeof x === 'object')
    .sort((a, b) => String(a.d || '').localeCompare(String(b.d || '')));

  DA.today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  DA.fdate = (iso) => { if (!iso) return ''; const d = new Date(iso + 'T00:00'); return isNaN(d) ? iso : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }); };
  DA.$ = (s, r) => (r || document).querySelector(s);
  DA.$$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  DA.trLower = (s) => String(s || '').toLocaleLowerCase('tr-TR');
  DA.formData = (f) => { const o = {}; new FormData(f).forEach((v, k) => { o[k] = v; }); return o; };

  const ICONS = {
    home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
    calc: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h8"/>',
    apple: '<path d="M12 7c-2-2-6-1.5-7 2-1 3.5 1 9 4 11 1.2.8 2 .3 3 0s1.8.8 3 0c3-2 5-7.5 4-11-1-3.5-5-4-7-2z"/><path d="M12 7c0-2 1-4 3-5"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 21c0-4 3-7 7-7s7 3 7 7"/><path d="M17 4.5a3.5 3.5 0 0 1 0 7M22 21c0-3-1.5-5.5-4-6.5"/>',
    book: '<path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4z"/><path d="M20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    back: '<path d="M15 18l-6-6 6-6"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    share: '<path d="M12 3v12M8 7l4-4 4 4M5 12v8h14v-8"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    note: '<path d="M6 3h12v18H6z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    cards: '<rect x="3" y="6" width="14" height="14" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v12"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
    save: '<path d="M12 3v12M8 11l4 4 4-4M5 19h14"/>',
    menu: '<path d="M5 4h14v16H5z"/><path d="M8 9h8M8 13h8M8 17h5"/>',
    heart: '<path d="M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
    baby: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5"/><path d="M10 8h.01M14 8h.01"/>',
    drop: '<path d="M12 3s6 6.4 6 10.5A6 6 0 0 1 6 13.5C6 9.4 12 3 12 3z"/>',
    flask: '<path d="M10 3h4M11 3v6L5.5 18A2 2 0 0 0 7.2 21h9.6a2 2 0 0 0 1.7-3L13 9V3"/><path d="M8.5 14h7"/>',

    /* --- Bölüme özgü ikonlar. Eskiden table 10, book 8, apple 13 yerde
       kullanılıyordu; ekranlar birbirinden ayırt edilemiyordu. Aynı çizgi
       stili (24x24 kutu, stroke, yuvarlak uç) korunuyor. --- */
    /* antropometri */
    scale: '<path d="M4 8h16l-2 12H6z"/><path d="M12 8V4"/><circle cx="12" cy="3" r="1.4"/><path d="M9 12h6"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.6"/><path d="M12 4v2M12 18v2M4 12h2M18 12h2"/>',
    tape: '<rect x="3" y="7" width="18" height="10" rx="3"/><path d="M7 7v3M10 7v2M13 7v3M16 7v2"/><circle cx="12" cy="14" r="1.6"/>',
    trend: '<path d="M3 7l6 6 4-4 8 8"/><path d="M21 12v5h-5"/>',
    /* enerji */
    flame: '<path d="M12 21c3.9 0 6.5-2.6 6.5-6 0-4.5-4.5-6.5-4-12-3 1.5-5.5 4.5-5.5 8 0 1.5.6 2.5 1 3-1.5 0-2.5-1-3-2-.6 1-1.5 2-1.5 3.5 0 3 2.6 5.5 6.5 5.5z"/>',
    pulse: '<path d="M2 12h4l2.5-7 4 14L15.5 12H22"/>',
    /* değişim ve karbonhidrat */
    swap: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
    syringe: '<path d="M14 4l6 6M18 6l-9 9-4 1 1-4 9-9z"/><path d="M11 9l4 4M5.5 18.5L3 21"/>',
    split: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v8.5h8.5"/><path d="M12 12L6 18"/>',
    gauge: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4.5-5"/><circle cx="12" cy="17" r="1.3"/>',
    /* çocuk ve gebelik */
    growth: '<path d="M4 20V4M4 20h16"/><path d="M7 16l3.5-5 3 3L20 7"/><circle cx="7" cy="16" r="1.2"/><circle cx="20" cy="7" r="1.2"/>',
    pregnant: '<circle cx="12" cy="4.5" r="2.2"/><path d="M12 7c-2 0-3 1.5-3 3.5v3c0 3.5 1.5 4.5 1.5 7.5"/><path d="M12 10.5c3 0 4.5 1.8 4.5 4s-1.5 4-4.5 4"/>',
    /* tarama ve risk */
    clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.8h6V4"/><path d="M9 10h6M9 14h6M9 18h3"/>',
    alert: '<path d="M12 3.5L21.5 20H2.5z"/><path d="M12 10v4.5M12 17.5h.01"/>',
    /* klinik */
    iv: '<path d="M10 2h4v5l-2 2-2-2z"/><path d="M12 9v11"/><path d="M9 20h6"/><path d="M12 13h3"/>',
    drip: '<rect x="8" y="2" width="8" height="8" rx="2"/><path d="M12 10v4"/><path d="M12 22a2.5 2.5 0 0 0 2.5-2.5c0-1.6-2.5-4-2.5-4s-2.5 2.4-2.5 4A2.5 2.5 0 0 0 12 22z"/>',
    /* spor */
    run: '<circle cx="15" cy="4.5" r="2"/><path d="M8 21l3-5-2.5-3 1.5-5 3.5 2 2 3h3"/><path d="M8.5 8L5 10"/>',
    sweat: '<path d="M7 3.5s4 4.3 4 7a4 4 0 0 1-8 0c0-2.7 4-7 4-7z"/><path d="M17 11s3 3.2 3 5a3 3 0 0 1-6 0c0-1.8 3-5 3-5z"/>',
    battery: '<rect x="2.5" y="7" width="16" height="10" rx="2.5"/><path d="M21.5 11v2"/><path d="M6 11v2M9.5 11v2"/>',
    /* referans */
    checklist: '<path d="M4 6l1.6 1.6L8.5 4.7M4 13l1.6 1.6L8.5 11.7M4 20l1.6 1.6L8.5 18.7"/><path d="M12 6.5h8M12 13.5h8M12 20.5h8"/>',
    grid: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>',
    bars: '<path d="M4 20V4"/><path d="M4 20h16"/><rect x="7" y="11" width="3.5" height="6" rx="1"/><rect x="13" y="7" width="3.5" height="10" rx="1"/>',
    bowl: '<path d="M3 11h18a9 9 0 0 1-18 0z"/><path d="M8 8c0-1.5 1.8-2 4-2s4 .5 4 2"/><path d="M5 20h14"/>',
    treat: '<circle cx="12" cy="12" r="5"/><path d="M7 12L3 9.5v5L7 12z"/><path d="M17 12l4-2.5v5L17 12z"/><path d="M10.5 11h.01M13 13h.01"/>',
    walk: '<circle cx="13" cy="4" r="2"/><path d="M11 21l1.5-6-2.5-2.5V9l3-2 2.5 3 2.5 1"/><path d="M10 13l-2 8"/>',
    leaf: '<path d="M20 4C10 4 4 9 4 16c0 2 .8 3.4.8 3.4S9 12 20 9c0 0-1 6-6 9 8 0 6-14 6-14z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.6h.01"/>'
  };
  /* Besin grubu ve öğün simgeleri (Kasım 2026 görsel yenileme): fotoğraf
     yerine aynı çizgi dilinde çizim. Fotoğraf hem lisans ister hem
     çevrimdışı önbelleği megabaytlarca büyütürdü. */
  Object.assign(ICONS, {
    tahil: '<path d="M12 21V7"/><path d="M12 11.5c-2.4 0-3.9-1.4-4.3-3.8 2.4 0 3.9 1.4 4.3 3.8zM12 11.5c2.4 0 3.9-1.4 4.3-3.8-2.4 0-3.9 1.4-4.3 3.8zM12 16c-2.4 0-3.9-1.4-4.3-3.8 2.4 0 3.9 1.4 4.3 3.8zM12 16c2.4 0 3.9-1.4 4.3-3.8-2.4 0-3.9 1.4-4.3 3.8zM12 7c-1.2-.9-1.6-2.3-1-3.8 1.4.5 1.9 2 1 3.8zM12 7c1.2-.9 1.6-2.3 1-3.8-1.4.5-1.9 2-1 3.8z"/>',
    sut: '<path d="M9 2.5h6v3.2l2 3.3V20a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 20V9l2-3.3z"/><path d="M7 12.5h10"/><path d="M9 5.7h6"/>',
    balik: '<path d="M2.5 12c3.2-4.6 9.4-6 14.4-1.8L21 7v10l-4.1-3.2C11.9 18 5.7 16.6 2.5 12z"/><path d="M7.5 10.8h.01"/>',
    yumurta: '<path d="M12 2.8c-3.6 0-6.7 5.7-6.7 10.4a6.7 6.7 0 0 0 13.4 0c0-4.7-3.1-10.4-6.7-10.4z"/><path d="M9.2 13.5a2.8 2.8 0 0 0 2.8 2.8"/>',
    havuc: '<path d="M15.6 8.4c-1.6-1.6-4.2-1.4-5.6.3L3.7 19.5c-.4.6.2 1.2.8.8l10.8-6.3c1.7-1.4 1.9-4 .3-5.6z"/><path d="M15.6 8.4L20 4M16.4 6.2l.6-3M17.8 7.6l3-.6"/><path d="M9.2 12.8l1.4 1.4M6.8 16.6l1.3 1.3"/>',
    badem: '<path d="M12 2.8c-4.1 3-6 7.2-6 11a6 6 0 0 0 12 0c0-3.8-1.9-8-6-11z"/><path d="M12 7c-1.4 2.6-1.9 5.2-1.4 8.2"/>',
    fasulye: '<path d="M8.3 3.6C5 4.6 3.4 8.8 5 13c1.7 4.4 6.2 7.7 10.2 6.2 4-1.4 5.1-6.1 2.6-8.6-1.5-1.5-3.1-1-4.6-2.6S11.5 2.6 8.3 3.6z"/><path d="M9.5 9.5c.5 1.5 1.7 2.4 3.2 2.6"/>',
    bardak: '<path d="M6 8h12l-1.3 11.6a1.2 1.2 0 0 1-1.2 1H8.5a1.2 1.2 0 0 1-1.2-1z"/><path d="M5 8h14"/><path d="M13 8l2.2-5H18"/><path d="M7 13h10"/>',
    aksam: '<path d="M3 18h18"/><path d="M7 18a5 5 0 0 1 10 0"/><path d="M12 6.5v3M5.6 10.1l1.9 1.9M18.4 10.1l-1.9 1.9M8 21h8"/>',
    ay: '<path d="M19.5 14.6A8 8 0 1 1 9.4 4.5a6.4 6.4 0 0 0 10.1 10.1z"/>'
  });
  DA.icon = (n) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[n] || '') + '</svg>';
  const BESIN_IKON = { 'Tahıl & Ekmek': 'tahil', 'Süt & Ürünleri': 'sut', 'Et, Balık & Tavuk': 'balik', 'Yumurta & Baklagil': 'yumurta',
    'Sebze': 'havuc', 'Meyve': 'apple', 'Kuruyemiş & Tohum': 'badem', 'Yağ, Şeker & Tatlı': 'treat', 'Türk Mutfağı': 'bowl', 'İçecek': 'bardak' };
  /* TÜBER porsiyon tablosu gibi başka kaynakların grup adları: ada göre tahmin */
  DA.besinIkonAdi = (cat) => {
    if (BESIN_IKON[cat]) return BESIN_IKON[cat];
    const k = DA.trLower ? DA.trLower(String(cat || '')) : String(cat || '').toLowerCase();
    return /süt|yoğurt|peynir|kefir/.test(k) ? 'sut' : /et|balık|tavuk|kırmızı/.test(k) ? 'balik' : /yumurta/.test(k) ? 'yumurta'
      : /baklagil|kurubaklagil/.test(k) ? 'fasulye' : /ekmek|tahıl|pirinç|makarna/.test(k) ? 'tahil' : /sebze/.test(k) ? 'havuc'
      : /meyve/.test(k) ? 'apple' : /kuruyemiş|yağlı tohum|tohum/.test(k) ? 'badem' : /yağ|şeker|tatlı/.test(k) ? 'treat'
      : /içecek/.test(k) ? 'bardak' : 'bowl';
  };
  /* Simge grubun rengini taşır (grp-*): liste taranırken grup bir bakışta
     seçilsin. Yanında besin adı ve kategori yazısı hep var. */
  DA.besinIkon = (cat) => { const ad = DA.besinIkonAdi(cat); return '<span class="ic bg grp-' + ad + '" aria-hidden="true">' + DA.icon(ad) + '</span>'; };
  const OGUN_IKON = { kahvalti: 'sun', ara1: 'apple', ogle: 'bowl', ara2: 'badem', aksam: 'aksam', gece: 'ay',
    'Kahvaltı': 'sun', 'Kuşluk': 'apple', 'Öğle': 'bowl', 'İkindi': 'badem', 'Akşam': 'aksam', 'Gece ara öğünü': 'ay', 'Gece': 'ay' };
  DA.ogunIkon = (k) => '<span class="oi" aria-hidden="true">' + DA.icon(OGUN_IKON[k] || 'bowl') + '</span>';

  /* ---- arayüz: toast / sheet ---- */
  let toastT;
  /* Ekran okuyucu duyurusu: önce boşaltılır, kısa süre sonra yazılır; aynı
     ileti art arda gelince de okunur. Toast'ın kendisi canlı bölge değildi
     (gizli öğede oluşan canlı bölge güvenilmez): "Kaydedilemedi" gibi
     iletiler ve form hataları VoiceOver'a hiç gitmiyordu. */
  let duyuruT;
  DA.duyur = (m) => {
    const d = DA.$('#duyuru'); if (!d) return;
    d.textContent = ''; clearTimeout(duyuruT);
    duyuruT = setTimeout(() => { d.textContent = m; }, 60);
  };
  DA.toast = (msg) => {
    const t = DA.$('#toast'); t.textContent = msg; t.hidden = false;
    t.removeAttribute('role');
    DA.duyur(msg);
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600);
  };

  /* Geri alınabilir silme.
     Silmeden önce onay sormak yerine siliyoruz ve birkaç saniye "Geri al"
     sunuyoruz. Yanlış dokunma maliyeti tek dokunuşa iner; doğru dokunmada
     ise hiç engel çıkmaz. Sil/geri al dışındaki yıkıcı işlemler (tüm veriyi
     silmek, yedeğin üzerine yazmak) onay sormaya devam eder. */
  let _geriAl = null;
  DA.silGeriAl = (mesaj, geriAlFn, sure) => {
    _geriAl = geriAlFn;
    const t = DA.$('#toast');
    t.innerHTML = '<span class="gmsg"></span>' +
      '<button class="gbtn" data-act="geriAl">Geri al</button>';
    DA.$('.gmsg', t).textContent = mesaj;
    t.hidden = false;
    t.removeAttribute('role');
    DA.duyur(mesaj + '. Geri alınabilir.');
    /* 6 sn klavye, anahtar denetimi ya da VoiceOver ile "Geri al"a ulaşmaya
       yetmiyordu (sağlık verisi siliniyor): 12 sn; odak ya da imleç
       üstündeyken sayaç durur, ayrılınca yeniden başlar. */
    _geriSure = sure || 12000;
    geriSayac();
    if (!_geriDinle) {
      _geriDinle = true;
      const dur = () => { if (_geriAl) clearTimeout(toastT); }, devam = () => { if (_geriAl) geriSayac(); };
      t.addEventListener('focusin', dur); t.addEventListener('mouseenter', dur);
      t.addEventListener('focusout', devam); t.addEventListener('mouseleave', devam);
    }
  };
  let _geriSure = 12000, _geriDinle = false;
  function geriSayac() {
    const t = DA.$('#toast');
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; _geriAl = null; }, _geriSure);
  }
  /* Sayfa (sheet) açıkken odak içeride kalmalı, Escape kapatmalı ve kapanınca
     odak onu açan öğeye dönmeli. Aksi hâlde klavyeyle kullanan biri sayfanın
     arkasındaki ekranda kaybolur. */
  const ODAKLANIR = 'a[href],button:not([disabled]),input:not([type=hidden]):not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';
  let _acan = null;

  DA.sheet = (title, html, mount) => {
    _acan = document.activeElement;
    DA.$('#sheetTitle').textContent = title;
    const b = DA.$('#sheetBody'); b.innerHTML = html; b.scrollTop = 0;
    DA.$('#sheet').hidden = false;
    if (mount) mount(b);
    const f = DA.$('input:not([type=radio]):not([type=hidden]),textarea', b);
    if (f && !f.dataset.nofocus) setTimeout(() => { try { f.focus(); } catch (e) { /* yok say */ } }, 60);
    else setTimeout(() => { const ilk = DA.$(ODAKLANIR, DA.$('#sheet')); if (ilk) try { ilk.focus(); } catch (e) { /* yok say */ } }, 60);
  };
  DA.closeSheet = () => {
    const s = DA.$('#sheet');
    if (s.hidden) return;
    s.hidden = true; DA.$('#sheetBody').innerHTML = '';
    if (_acan && document.contains(_acan)) { try { _acan.focus(); } catch (e) { /* yok say */ } }
    _acan = null;
  };
  DA.sheetAcik = () => !DA.$('#sheet').hidden;

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (DA.sheetAcik()) { e.preventDefault(); DA.closeSheet(); return; }
      /* Sayfa kapalıyken Escape aramayı temizler ya da bir üst ekrana döner */
      const geri = DA.$('#backBtn');
      if (geri && !geri.hidden) { e.preventDefault(); DA.actions.back(geri); }
      return;
    }
    if (e.key !== 'Tab' || !DA.sheetAcik()) return;
    /* Odak tuzağı: Tab sırası sayfanın içinde döner */
    const alan = DA.$$(ODAKLANIR, DA.$('#sheet')).filter((el) => el.offsetParent !== null);
    if (!alan.length) return;
    const ilk = alan[0], son = alan[alan.length - 1];
    if (e.shiftKey && document.activeElement === ilk) { e.preventDefault(); son.focus(); }
    else if (!e.shiftKey && document.activeElement === son) { e.preventDefault(); ilk.focus(); }
  });

  /* ---- ihtiyaç anında veri yükleme ----
     Büyük veri dosyaları açılışta değil, ilgili ekran ilk açıldığında yüklenir.
     Service worker hepsini önbelleğe aldığı için çevrimdışı çalışma bozulmaz. */
  DA.LAZY = {
    growth: ['js/data-growth.js'],
    tuber: ['js/data-tuber.js', 'js/data-oruntu.js'],
    hedef: ['js/data-hedef.js', 'js/data-icerik.js', 'js/data-karsilama.js', 'js/data-eslestirme.js'],
    porsiyon: ['js/data-porsiyon.js'],
    porsiyonBesin: ['js/data-porsiyonbesin.js'],
    istege: ['js/data-istege.js'],
    ornekMenu: ['js/data-menu.js'],
    bebek: ['js/data-bebek.js'],
    gebe: ['js/data-gebe.js'],
    pal: ['js/data-pal.js'],
    gi: ['js/data-gi.js'],
    enerjiRef: ['js/data-enerji.js'],
    yontem: ['js/data-yontem.js'],
    sporcu: ['js/data-sporcu.js'],
    sporperf: ['js/data-sporperf.js'],
    degisim: ['js/data-degisim.js'],
    toplu: ['js/data-toplu.js'],
    vejetaryen: ['js/data-vejetaryen.js'],
    bls: ['js/data-bls.js'],
    blsSozluk: ['js/data-bls-sozluk.js'],
    blsKoken: ['js/data-bls-koken.js']
  };
  /* Genel arama needAll ile her şeyi yükler. BLS (~2,8 MB) ona dahil değil:
     tek bir harf yazmak telefonda megabaytlarca veri ayrıştırtıyordu. Genel
     arama BLS'yi kendi ekranına yönlendirir (js/search.js). */
  DA.LAZY_AGIR = ['bls', 'blsSozluk', 'blsKoken'];
  const _yuklu = {};
  function script(src) {
    if (_yuklu[src]) return _yuklu[src];
    _yuklu[src] = new Promise((ok, hata) => {
      const el = document.createElement('script');
      el.src = src; el.async = false;
      el.onload = ok; el.onerror = () => hata(new Error(src));
      document.head.appendChild(el);
    });
    return _yuklu[src];
  }
  DA.hazir = (keys) => (keys || []).every((k) => DA.data[k]);
  /* Sırayla yükler: data-oruntu.js, data-tuber.js'in üstüne yazar */
  DA.need = (keys) => {
    const src = [];
    (keys || []).forEach((k) => { if (!DA.data[k]) (DA.LAZY[k] || []).forEach((f) => { if (src.indexOf(f) < 0) src.push(f); }); });
    return src.reduce((z, f) => z.then(() => script(f)), Promise.resolve());
  };
  DA.needAll = () => DA.need(Object.keys(DA.LAZY).filter((k) => DA.LAZY_AGIR.indexOf(k) < 0));

  /* ---- yönlendirici ---- */
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const i = h.indexOf('?');
    const path = i >= 0 ? h.slice(0, i) : h;
    return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(i >= 0 ? h.slice(i + 1) : '') };
  }
  DA.go = (p) => { location.hash = '#/' + p; };
  const ANA_SEKME = ['ana', 'hesapla', 'besin', 'danisan', 'referans'];
  const baslikKaydir = () => document.body.classList.toggle('kaydi', window.scrollY > 34);
  window.addEventListener('scroll', baslikKaydir, { passive: true });
  let _sonAdres = null;
  DA.render = (keepScroll) => {
    const { parts, q } = parseHash();
    const root = parts[0] || 'ana';
    /* Kasa kilitliyse hangi adres istenirse istensin yalnız kilit ekranı */
    const kilitli = !!(DA._kasa.zarf && !DA._kasa.yazici);
    document.body.classList.toggle('kasa-kilitli', kilitli);
    const view = kilitli && DA.views._kilitEkrani ? DA.views._kilitEkrani : (DA.views[root] || DA.views.ana);
    let out;
    try { out = view(parts.slice(1), q); }
    catch (e) { console.error(e); out = { title: 'Hata', html: '<div class="card"><b>Bir şeyler ters gitti.</b><p class="muted small">' + DA.esc(e.message) + '</p><a class="btn" href="#/ana">Ana sayfa</a></div>' }; }
    const app = DA.$('#app');
    const y = window.scrollY;
    /* Depolama kilitliyse her ekranın başında uyar: sessizce çalışmaya devam etmek,
       kullanıcının kaydedildiğini sanıp veri kaybetmesine yol açar. */
    app.innerHTML = (_kilit ? kilitHtml() : '') + out.html;
    /* Ekran değişince giriş animasyonu yeniden oynar (yalnız ilk açılışta
       oynuyordu). Aynı ekranın yeniden çizimi (keepScroll) oynatmaz: her
       düğmede sayfa titrerdi. reduced-motion açıkken CSS animasyonu siler. */
    const adres = parts.join('/');
    if (!keepScroll && adres !== _sonAdres) { app.style.animation = 'none'; void app.offsetWidth; app.style.animation = ''; }
    _sonAdres = adres;
    DA.$('#title').textContent = out.title || 'Diyet Asistanı';
    const back = DA.$('#backBtn');
    back.hidden = !out.back;
    back.dataset.to = out.back || '';
    /* Geçerli sekme aria-current taşır: yalnız renk ve çizgiyle belliydi,
       VoiceOver hangi sekmede olunduğunu söyleyemiyordu. */
    DA.$$('#tabs a').forEach((a) => {
      const on = a.dataset.tab === (out.tab || root);
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    /* Üst çubuk sade: ayarlar yalnız beş ana sekmede, arama ana sekmelerde
       ve tek düzeyli listelerde. Alt ekranlarda geri + başlık + (varsa)
       favori kalır; önceden üç simge başlığı "Enerji ihtiyacı & …" diye
       kesiyordu. */
    /* Kilit ekranı ana sekme adresinde açılsa da büyük başlık almaz: kartta
       ad zaten başlık, büyük başlık kartı ortadan aşağı itiyordu. */
    const anaSekme = !kilitli && !out.noHeader && parts.length <= 1 && ANA_SEKME.indexOf(root) >= 0;
    DA.$('#gearBtn').hidden = !anaSekme;
    DA.$('#searchBtn').hidden = root === 'ara' || parts.length > 1;
    /* Büyük başlık (iOS): ana sekmelerde içeriğin başında büyük yazılır,
       üst çubuktaki küçük başlık kaydırınca belirir. Ekran okuyucu için asıl
       başlık üst çubuktaki h1; büyük olan yalnız görsel (aria-hidden). */
    document.body.classList.toggle('buyuk-baslik', anaSekme);
    if (anaSekme && out.title) app.insertAdjacentHTML('afterbegin', '<div class="buyuk-bas" aria-hidden="true">' + DA.esc(out.title) + '</div>');
    baslikKaydir();
    const fb = DA.$('#favBtn');
    fb.hidden = !out.fav;
    if (out.fav) {
      const on = DA.isFav(out.fav.h);
      fb.classList.toggle('on', on);
      fb.setAttribute('aria-pressed', on ? 'true' : 'false');
      fb.setAttribute('aria-label', on ? 'Favorilerden çıkar' : 'Favorilere ekle');
      fb.dataset.h = out.fav.h; fb.dataset.t = out.fav.t; fb.dataset.ico = out.fav.ico || 'calc';
    }
    /* Yuvarlak eylem yuvası: sayfanın kendi "+" düğmesi varsa genel hızlı
       işlem düğmesi gizlenir, ikisi üst üste binmesin. */
    const hz = DA.$('#hizliBtn');
    if (hz) hz.hidden = !!app.querySelector('.fab') || root === 'yazdir';
    /* Bölüm başlıkları (.sect) görsel olarak başlık ama div: VoiceOver
       başlık rotoru boştu, uzun danışan dosyasında asıl gezinti yolu bu. */
    app.querySelectorAll('.sect').forEach((x) => { x.setAttribute('role', 'heading'); x.setAttribute('aria-level', x.closest('.card') ? '3' : '2'); });
    if (out.mount) out.mount(app);
    if (parts.length > 1 && out.title && !out.noRecent) {
      const h = '#/' + parts.map(encodeURIComponent).join('/'), r = DA.recents();
      const i = r.findIndex((x) => x.h === h);
      if (i >= 0) r.splice(i, 1);
      r.unshift({ h, t: out.title, ico: out.ico || 'calc' });
      if (r.length > 8) r.length = 8;
      DA.save();
    }
    window.scrollTo(0, keepScroll ? y : 0);
    DA.$('#top').style.display = out.noHeader ? 'none' : '';
    /* Kaydırma yerine konduktan sonra: mount() bundan önce çalışır, o anda
       sayfa en üstte sayılır (ör. danışan bölüm çipi yeniden çizimde
       Özet'e dönüyordu). Konum değişmezse scroll olayı da gelmez. */
    if (out.yerlesince) out.yerlesince(app);
  };
  function kilitHtml() {
    return '<div class="note bad"><b>Veriler kaydedilmiyor.</b> ' + DA.esc(_kilit) +
      (_ham ? ' Diskteki ham kayıt (' + _ham.length + ' karakter) olduğu gibi duruyor; ' +
        'önce indir, sonra karar ver.' : '') +
      '<div class="row gap" style="margin-top:10px">' +
      (_ham ? '<button class="btn sm" data-act="hamIndir">Ham kaydı indir</button>' : '') +
      '<button class="btn ghost sm" data-act="kilitAc">Sıfırdan başla</button></div></div>';
  }
  DA.actions = DA.actions || {};
  DA.actions.hamIndir = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([_ham], { type: 'text/plain' }));
    a.download = 'diyet-asistani-ham-kayit-' + DA.today() + '.txt';
    document.body.appendChild(a); a.click(); a.remove();
  };
  DA.actions.kilitAc = () => {
    if (!confirm('Okunamayan kayıt silinecek ve boş bir durumla başlanacak. ' +
      'Ham kaydı indirdiysen sorun yok. Devam edilsin mi?')) return;
    DA.depoKilitAc(); DA.render();
  };

  DA.refresh = () => DA.render(true);
  window.addEventListener('hashchange', () => { DA.closeSheet(); DA.render(false); });

  /* ---- olay temsilcisi ---- */
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const fn = DA.actions[el.dataset.act];
    if (fn) { if (el.tagName !== 'INPUT') e.preventDefault(); fn(el, e); }
  });
  document.addEventListener('submit', (e) => {
    const f = e.target.closest('[data-form]');
    if (f && DA.forms[f.dataset.form]) { e.preventDefault(); DA.forms[f.dataset.form](f, e); }
  });
  document.addEventListener('input', (e) => {
    const el = e.target.closest('[data-live]');
    if (el && DA.live[el.dataset.live]) DA.live[el.dataset.live](el, e);
  });
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-change]');
    if (el && DA.live[el.dataset.change]) DA.live[el.dataset.change](el, e);
  });

  DA.actions.geriAl = () => {
    const fn = _geriAl; _geriAl = null;
    DA.$('#toast').hidden = true; clearTimeout(toastT);
    if (!fn) return;
    fn();
    DA.save(); DA.render(true); DA.toast('Geri alındı');
  };
  DA.actions.back = (el) => { if (el.dataset.to) DA.go(el.dataset.to); else history.back(); };
  DA.actions.closeSheet = () => DA.closeSheet();

  /* ortak: paylaş / kopyala */
  DA.shareText = async (title, text) => {
    try {
      if (navigator.share) { await navigator.share({ title, text }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); DA.toast('Metin panoya kopyalandı'); }
    catch (e) { DA.sheet('Metni kopyala', '<textarea readonly rows="12" style="width:100%">' + DA.esc(text) + '</textarea>'); }
  };

  /* Yeni sürüm çubuğu — service worker yenisini indirdiğinde gösterilir */
  DA.showUpdate = () => {
    if (document.getElementById('updBar')) return;
    const d = document.createElement('div');
    d.id = 'updBar'; d.className = 'updbar';
    d.setAttribute('role', 'status');   /* belirince duyurulsun */
    d.innerHTML = '<span>Yeni sürüm hazır</span><button class="btn sm" data-act="doUpdate">Yenile</button>' +
      '<button class="iconbtn" data-act="hideUpdate" aria-label="Kapat">\u2715</button>';
    document.body.appendChild(d);
  };
  DA.actions.doUpdate = () => {
    const reg = DA._sw;
    if (reg && reg.waiting) reg.waiting.postMessage('skipWaiting');
    else location.reload();
  };
  DA.actions.hideUpdate = () => { const b = document.getElementById('updBar'); if (b) b.remove(); };

  /* Boş durum: ne yok, neden işe yarar, nasıl başlanır.
     Eski imza (ikon, metin) geriye dönük çalışmaya devam eder; yeni kullanım
     bir nesne alır: { ico, baslik, aciklama, eylem:{ act|href, etiket, ico } }. */
  /* Bulunamayan kayıt: düz bir "X bulunamadı." kartı kullanıcıyı ekranda
     bırakıyordu (geri dönmek için üst sol köşeye gitmek gerekiyordu). Boş
     durum kuralı: ne olduğunu, nedenini ve çıkış düğmesini ver. */
  DA.bulunamadi = (baslik, href, etiket, ico) => DA.emptyState('search', { baslik,
    aciklama: 'Silinmiş ya da adresi değişmiş olabilir.', eylem: { href, etiket, ico } });
  DA.emptyState = (ico, o) => {
    if (typeof o === 'string') o = { html: o };          /* eski çağrılar */
    o = o || {};
    const dugme = o.eylem
      ? (o.eylem.href
          ? '<a class="btn" href="' + o.eylem.href + '">' + (o.eylem.ico ? DA.icon(o.eylem.ico) : '') + ' ' + DA.esc(o.eylem.etiket) + '</a>'
          : '<button class="btn" data-act="' + o.eylem.act + '"' +
            (o.eylem.veri ? ' ' + o.eylem.veri : '') + '>' +
            (o.eylem.ico ? DA.icon(o.eylem.ico) : '') + ' ' + DA.esc(o.eylem.etiket) + '</button>')
      : '';
    return '<div class="empty">' + DA.icon(ico) +
      (o.html ? '<div>' + o.html + '</div>'
        : '<div class="eb">' + DA.esc(o.baslik || '') + '</div>' +
          (o.aciklama ? '<p class="ea">' + DA.esc(o.aciklama) + '</p>' : '')) +
      (dugme ? '<div class="ed">' + dugme + '</div>' : '') + '</div>';
  };

  /* ---- yükleme iskeleti ----
     Tembel yüklenen ekranlar önce boş bir "Yükleniyor…" satırı gösteriyordu:
     ekran bir an bomboş kalıyor, veri gelince yerleşim zıplıyordu. İskelet
     gelecek içeriğin kaba biçimini aynı yükseklikte çizer, böylece göz nereye
     bakacağını bilir ve sayfa yerinden oynamaz.
     Ekran okuyucuya sızmaması için kapsayıcı aria-hidden; bekleme durumu
     yanındaki aria-live bölgesinden metin olarak duyurulur. */
  const ISKELET = {
    /* hesaplayıcı: etiket + girdi çiftleri, ardından sonuç kartı */
    form: () => '<div class="card">' +
        yinele(4, '<div class="skr"><span class="sk sk-t" style="width:38%"></span><span class="sk sk-in"></span></div>') +
      '</div><div class="card">' +
        '<span class="sk sk-t" style="width:30%"></span>' +
        '<span class="sk sk-v"></span>' +
        '<span class="sk sk-t" style="width:64%"></span>' +
      '</div>',
    /* liste: satır başına ikon yuvası + iki metin çizgisi */
    liste: (n) => '<div class="list">' +
      yinele(n || 5, '<div class="skli"><span class="sk sk-ico"></span>' +
        '<span><span class="sk sk-t" style="width:52%"></span>' +
        '<span class="sk sk-t sk-t2" style="width:34%"></span></span></div>') + '</div>',
    /* grafik: başlık çizgisi + çizim alanı */
    grafik: () => '<div class="card">' +
      '<span class="sk sk-t" style="width:44%"></span><span class="sk sk-gr"></span>' +
      '<div class="skr mt-s"><span class="sk sk-t" style="width:28%"></span>' +
      '<span class="sk sk-t" style="width:28%"></span></div></div>',
    /* belge: yazdırma/paylaşma çıktısı — başlık, birkaç tablo satırı */
    belge: () => '<div class="card">' +
      '<span class="sk sk-v" style="width:58%"></span>' +
      '<span class="sk sk-t" style="width:40%"></span>' +
      yinele(6, '<div class="skr"><span class="sk sk-t" style="width:46%"></span>' +
        '<span class="sk sk-t" style="width:18%"></span></div>') + '</div>'
  };
  function yinele(n, s) { let o = ''; for (let i = 0; i < n; i++) o += s; return o; }

  /* tur: form | liste | grafik | belge ; mesaj ekran okuyucuya okunur */
  DA.iskelet = (tur, mesaj, n) => {
    const yap = ISKELET[tur] || ISKELET.liste;
    return '<div class="sr-only" role="status" aria-live="polite">' +
        DA.esc(mesaj || 'Yükleniyor') + '</div>' +
      '<div class="skel" aria-hidden="true">' + yap(n) + '</div>';
  };
})();
