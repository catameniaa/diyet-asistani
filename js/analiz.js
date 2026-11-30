/* Menü besin analizi — BeBiS benzeri ayrıntılı değerlendirme (#/analiz/<menü>)

   Neden: menü ekranı enerji ve makroyu, mikro besinde de yalnız TÜBER
   porsiyon tablosundaki 13 ögeyi gösteriyordu. BLS ve TürKomp menüye
   girebildiği için menünün tamamı ortak bir öge listesinde toplanır ve
   TÜBER 2022 referans değerleriyle karşılaştırılır. Geriçağırma da menü
   olarak tutulduğu için aynı ekran geriçağırma analizidir.

   Ortak öge listesi BLS'nin 68 ögesi + selenyum (BLS'de yok, TürKomp'ta ve
   TÜBER'de var). Her besin kendi kaynağından bu listeye eşlenir:
     BLS       anahtarlar aynı
     TürKomp   yalnız tanımı aynı olan ögeler (TK tablosu); türetilenler
               aşağıda gerekçesiyle
     uygulama  makrolar + TÜBER Ek 2.3.1 porsiyon panelinden tanımı açık olanlar

   Eksik değer SIFIR DEĞİLDİR: bir ögesi ölçülmemiş besin toplama girmez ve
   o öge "en az" diye işaretlenir; kaç besinde veri olmadığı yazılır.

   Toplu analiz (#/analiz/<menü>,<menü>,…): birkaç günün (ör. 3 günlük besin
   tüketim kaydı, birkaç geriçağırma) günlük ortalaması. Her besinin katkısı
   gün sayısına bölünür; böylece toplamlar, öğün dağılımı ve TÜBER kıyası
   "ortalama bir gün" içindir. */
(function () {
  'use strict';
  const { esc, fmt } = DA;

  /* ---- TürKomp → ortak öge ----
     Eşlenmeyenler bilerek dışarıda: "sistin" (TürKomp) BLS'deki sistein değil;
     toplam şeker TürKomp'ta galaktozsuz; omega-3/6 toplamı TürKomp'ta yok. */
  const TK = {
    kcal: 'enerji_kcal', su: 'su', prot: 'protein', yag: 'yag_toplam', kh: 'karbonhidrat', lif: 'lif_toplam_diyet', alk: 'alkol',
    sakaroz: 'sakaroz', glukoz: 'glukoz', fruktoz: 'fruktoz', laktoz: 'laktoz', nisasta: 'nisasta',
    lifCoz: 'lif_suda_cozunur', lifCozmez: 'lif_suda_cozunmeyen',
    doymus: 'yag_asitleri_toplam_doymus', tekli: 'yag_asitleri_toplam_tekli_doymamis', coklu: 'yag_asitleri_toplam_coklu_doymamis',
    la: 'yag_asidi_18_2_n_6_cis_cis', ala: 'yag_asidi_18_3_n_3_all_cis', epa: 'yag_asidi_20_5_n_3_all_cis',
    dha: 'yag_asidi_22_6_n_3_all_cis', kol: 'kolesterol',
    vitA: 'a_vitamini', retinol: 'retinol', bkaroten: 'beta_karoten', vitE: 'alfa_tokoferol',
    b1: 'tiamin', b2: 'riboflavin', niasinEs: 'niasin_esdegerleri_toplam', b6: 'b_6_vitamini_toplam', b12: 'b_12_vitamini',
    vitC: 'c_vitamini', folik: 'folik_asit_sentetik',
    na: 'sodyum_na', k: 'potasyum_k', ca: 'kalsiyum_ca', mg: 'magnezyum_mg', p: 'fosfor_p', fe: 'demir_fe', zn: 'cinko_zn',
    iyot: 'iyot_i', se: 'selenyum_se',
    ile: 'izolosin', leu: 'losin', lys: 'lizin', met: 'metiyonin', phe: 'fenilalanin', tyr: 'tirozin', thr: 'treonin',
    trp: 'triptofan', val: 'valin', his: 'histidin'
  };
  /* TürKomp'ta türetilenler:
     D vitamini: TürKomp yalnız D3 (kolekalsiferol) veriyor; BLS D2 + D3. D2
       hemen yalnız mantarda var, bu yüzden D3 alınır.
     K vitamini: BLS K1 + K2; TürKomp ikisini ayrı veriyor, ikisi de ölçülmüşse toplanır.
     Folat eşdeğeri (DFE) = gıda folatı + 1,7 × sentetik folik asit (BLS formülü).
       Folik asit zenginleştirilmemiş besinde yoktur; ölçülmemişse 0 sayılır. */
  function tkTuret(v) {
    const o = {};
    if (typeof v('d_3_vitamini_kolekalsiferol') === 'number') o.vitD = v('d_3_vitamini_kolekalsiferol');
    if (typeof v('k_1_vitamini') === 'number' && typeof v('k_2_vitamini') === 'number') o.vitK = v('k_1_vitamini') + v('k_2_vitamini');
    if (typeof v('folat_gida') === 'number') o.folat = v('folat_gida') + 1.7 * (v('folik_asit_sentetik') || 0);
    return o;
  }
  /* Uygulama besinlerinin TÜBER Ek 2.3.1 porsiyon paneli (js/foods.js MIKRO).
     A vitamini (RE mi RAE mi) ve "Folik asit" (gıda folatı mı DFE mi) kaynakta
     tanımlanmadığı için eşlenmedi — doğrulanmalı. */
  const TUBER_PANEL = {
    'Kolesterol': 'kol', 'Kalsiyum': 'ca', 'Demir': 'fe', 'Çinko': 'zn', 'Potasyum': 'k', 'C vitamini': 'vitC',
    'B1 vitamini': 'b1', 'B2 vitamini': 'b2', 'Niasin eşd.': 'niasinEs', 'B6 vitamini': 'b6', 'B12 vitamini': 'b12'
  };

  /* ---- TÜBER 2022 Ek 1.5 referansları ----
     Sütun adına göre eşlenir (sıraya değil): tablo yeniden çıkarılırsa
     sütun kayması sessizce yanlış hedef vermesin. */
  const ONERI = {
    ek151: { 'A vitamini': 'vitA', 'B6 vitamini': 'b6', 'B12 vitamini': 'b12', 'C vitamini': 'vitC', 'D vitamini': 'vitD',
      'E vitamini': 'vitE', 'K vitamini': 'vitK', 'Folat': 'folat', 'Niasin': 'niasinEs', 'Tiamin': 'b1', 'Riboflavin': 'b2',
      'Biotin': 'biotin', 'Pantotenik asit': 'b5' },
    ek152: { 'Kalsiyum': 'ca', 'Demir': 'fe', 'Bakır': 'cu', 'Magnezyum': 'mg', 'Fosfor': 'p', 'Sodyum': 'na', 'Potasyum': 'k',
      'Selenyum': 'se', 'Çinko': 'zn', 'İyot': 'iyot', 'Flor': 'flor', 'Manganez': 'mn', 'Molibden': 'mo' }
  };
  /* UL toplam alım içindir; dördü biçime özeldir ve besinle karşılaştırılmaz
     ya da yalnız o biçimle karşılaştırılır (EFSA 2006 UL derlemesi, IOM DRI):
       A vitamini → yalnız hazır vitamin A (retinol); karotenler dahil değil
       Folat     → yalnız sentetik folik asit
       Magnezyum → yalnız takviye ve ilaçtaki magnezyum (besindeki değil)
       Nikotinik asit / nikotinamid → yalnız takviye biçimleri */
  const UL = {
    ek154: { 'A vitamini': 'retinol', 'B6 vitamini': 'b6', 'B12 vitamini': 'b12', 'C vitamini': 'vitC', 'D vitamini': 'vitD',
      'E vitamini': 'vitE', 'K vitamini': 'vitK', 'Folat': 'folik', 'Tiamin': 'b1', 'Riboflavin': 'b2' },
    ek155: { 'Kalsiyum': 'ca', 'Demir': 'fe', 'Bakır': 'cu', 'Fosfor': 'p', 'Sodyum': 'na', 'Potasyum': 'k', 'Selenyum': 'se',
      'Çinko': 'zn', 'İyot': 'iyot', 'Flor': 'flor', 'Manganez': 'mn', 'Molibden': 'mo' }
  };
  /* Sodyumun yeterli alımı (2 g) üst hedef gibi okunur: aşmak iyi değildir */
  const UST_HEDEF = { na: 1 };
  /* Görüntüleme eşiği (klinik ölçüt değil): PRI'nin %70'i altı "düşük".
     AI'nin altı yetersizlik demek değildir (TÜBER/EFSA tanımı); renk nötr. */
  const DUSUK = 0.7;

  /* Ortak öge listesi: BLS ögeleri + selenyum (iyottan sonra) */
  function ogeler() {
    const o = DA.data.bls.oge.map((x) => ({ k: x[0], ad: x[2], birim: x[3], grup: x[4] }));
    const i = o.findIndex((x) => x.k === 'iyot');
    o.splice(i + 1, 0, { k: 'se', ad: 'Selenyum', birim: 'µg', grup: 'min' });
    return o;
  }

  /* Bir menü öğesinin 100 g'daki değerleri (ortak anahtarlarla) */
  function vektor(it) {
    const id = String(it.id || '');
    if (/^vb-/.test(id)) {
      const f = DA.vb.besin(id);
      if (!f) return { kaynak: 'yok', v: anlikVektor(it) };
      const T = DA.vb.kaynak(f.vb), r = f.satir, v = {};
      if (f.vb === 'bls') {
        DA.data.bls.oge.forEach((o, j) => { const x = DA.vb.sayi(r[j + 2]); if (x != null) v[o[0]] = x; });
      } else {
        const al = (k) => { const x = DA.vb.sayi(DA.vb.deger(r, k, T)); return x == null ? undefined : x; };
        Object.keys(TK).forEach((k) => { const x = al(TK[k]); if (x !== undefined) v[k] = x; });
        Object.assign(v, tkTuret(al));
      }
      return { kaynak: f.vb, v };
    }
    /* Uygulama listesinde olmayan kimlik (silinmiş kendi besini): "veri bankası
       yok" uyarısına karışıyordu, oysa TürKomp'la ilgisi yok */
    const f = DA.foods.get(id);
    if (!f) return { kaynak: 'bilinmiyor', v: {} };
    const v = { kcal: f.kcal, prot: f.p, kh: f.c, yag: f.f };
    if (typeof f.fib === 'number' && !f.custom) v.lif = f.fib;
    if (f.mik && f.por > 0) {
      f.mik.forEach((x) => { const k = TUBER_PANEL[x[0]]; if (k && typeof x[1] === 'number') v[k] = x[1] / f.por * 100; });
    }
    Object.keys(v).forEach((k) => { if (typeof v[k] !== 'number' || !isFinite(v[k])) delete v[k]; });
    return { kaynak: 'uygulama', v };
  }
  /* Veri bankası bu cihazda yoksa öğedeki makro anlık görüntüsü */
  function anlikVektor(it) {
    const s = it.s || {}, v = {};
    [['kcal', 'kcal'], ['prot', 'p'], ['kh', 'c'], ['yag', 'f'], ['lif', 'fib']].forEach((a) => { if (typeof s[a[1]] === 'number') v[a[0]] = s[a[1]]; });
    return v;
  }

  /* Besin grubu: her kaynağın kendi sınıflaması (BeBiS de BLS ana gruplarını
     gösterir). TÜBER besin gruplarına eşlenmedi: BLS "E" yumurtayla makarnayı,
     "H" baklagille kuruyemişi bir arada tutuyor; alt gruba inen bir eşleme ayrı
     bir sınıflama kararıdır. TürKomp dosyasında grup bilgisi yok. */
  function grupBul(it, kaynak) {
    const id = String(it.id || '');
    if (kaynak === 'yok') return { ad: 'Veri bankası bu cihazda yok', kaynak: '' };
    if (kaynak === 'bilinmiyor') return { ad: 'Listede bulunamayan besin', kaynak: '' };
    if (kaynak === 'bls') return { ad: DA.data.bls.grup[id.slice(7, 8)] || 'Grubu bilinmiyor', kaynak: 'BLS' };
    if (kaynak === 'turkomp') return { ad: 'Grup bilgisi yok', kaynak: 'TürKomp' };
    const f = DA.foods.get(id);
    return { ad: (f && f.cat) || 'Grubu bilinmiyor', kaynak: 'uygulama' };
  }

  /* ---- hesap ----
     Tek menü ya da menü dizisi. Dizide her besinin değeri gün sayısına (G)
     bölünür: toplam, öğün ve grup dağılımı ortalama bir günü anlatır. */
  function hesapla(mler) {
    const L = Array.isArray(mler) ? mler : [mler], G = L.length || 1;
    const O = ogeler(), ogunler = DA.foods.ogunler, satirlar = [];
    L.forEach((m, gun) => ogunler.forEach((og) => ((m && m.meals && m.meals[og]) || []).forEach((it) => {
      if (!(it.g > 0)) return;
      const ve = vektor(it), k = it.g / 100 / G, v = {};
      Object.keys(ve.v).forEach((a) => { v[a] = ve.v[a] * k; });
      const f = DA.foods.ogeBesin(it);
      satirlar.push({ og, gun, id: String(it.id || ''), ad: (f && f.n) || it.n || it.id, g: it.g, kaynak: ve.kaynak, grup: grupBul(it, ve.kaynak), v });
    })));
    const N = satirlar.length, top = {};
    O.forEach((o) => {
      let t = 0, n = 0;
      satirlar.forEach((s) => { if (typeof s.v[o.k] === 'number') { t += s.v[o.k]; n++; } });
      top[o.k] = { t, n, N };
    });
    const ogun = ogunler.map((og) => {
      const l = satirlar.filter((s) => s.og === og), x = {};
      ['kcal', 'prot', 'kh', 'yag'].forEach((a) => { x[a] = l.reduce((z, s) => z + (s.v[a] || 0), 0); });
      return { og, n: l.length, x };
    }).filter((x) => x.n);
    /* grup: enerji ve proteine göre, en çok enerji verenden aza */
    const gIdx = {}, grup = [];
    satirlar.forEach((s) => {
      const a = s.grup.kaynak + '|' + s.grup.ad;
      if (!gIdx[a]) { gIdx[a] = { ad: s.grup.ad, kaynak: s.grup.kaynak, n: 0, kcal: 0, prot: 0 }; grup.push(gIdx[a]); }
      gIdx[a].n++; gIdx[a].kcal += s.v.kcal || 0; gIdx[a].prot += s.v.prot || 0;
    });
    grup.sort((a, b) => b.kcal - a.kcal || b.prot - a.prot);
    return { O, satirlar, top, ogun, grup, N, G };
  }

  /* TÜBER satırı: önce cinsiyet satırları, eşleşmezse çocuk (ortak) satırları.
     Yaş bantları "5", "19-50", "≥70". 70 yaş hem "65-70" hem "≥70"de; tablo
     sırasındaki ilk eşleşme (65-70) alınır. */
  function bant(s) {
    s = String(s || '').trim();
    let m = /^(\d+)\s*-\s*(\d+)$/.exec(s);
    if (m) return [+m[1], +m[2]];
    m = /^≥\s*(\d+)$/.exec(s);
    if (m) return [+m[1], 200];
    m = /^(\d+)$/.exec(s);
    return m ? [+m[1], +m[1]] : null;
  }
  function satirBul(tablo, cins, yas) {
    const y = Math.floor(yas);
    for (const grup of [cins, 'cocuk']) {
      const r = tablo.r.find((x) => { if (x[0] !== grup) return false; const b = bant(x[1]); return b && y >= b[0] && y <= b[1]; });
      if (r) return r;
    }
    return null;
  }
  const aralik = (x) => (Array.isArray(x) ? [x[0], x[1]] : typeof x === 'number' ? [x, x] : null);

  /* Kişi: menüye bağlı danışan, yoksa profil, yoksa ekrandaki seçim */
  function kisi(m) {
    const S = DA.state(), c = m.c && (S.clients || []).find((x) => x.id === m.c);
    const tarih = m.date || DA.today();
    if (c && (c.sex === 'E' || c.sex === 'K')) {
      let yas = null;
      if (c.bdate && /^\d{4}-\d{2}-\d{2}$/.test(c.bdate)) {
        const b = c.bdate.split('-').map(Number), t = tarih.split('-').map(Number);
        yas = t[0] - b[0] - ((t[1] < b[1] || (t[1] === b[1] && t[2] < b[2])) ? 1 : 0);
      } else if (c.birth > 0) yas = +tarih.slice(0, 4) - c.birth;
      if (yas != null) return { cins: c.sex, yas, kaynak: 'danışan (' + c.name + ')' };
    }
    const p = S.profile || {};
    if (p.age > 0) return { cins: p.sex === 'K' ? 'K' : 'E', yas: p.age, kaynak: 'profil' };
    const u = S.ui.analiz;
    if (u && (u.cins === 'E' || u.cins === 'K') && u.yas > 0) return { cins: u.cins, yas: u.yas, kaynak: 'seçim' };
    return null;
  }

  /* Hedefler: { k: { a, b, tur, ul } } — a/b aralık uçları (tek değerde eşit) */
  function hedefler(ki, enerji) {
    const T = DA.data.tuber, O = {};
    ogeler().forEach((o) => { O[o.k] = o; });
    const ceviri = (birim, kanon) => {
      if (birim === kanon) return 1;
      if (birim === 'g' && kanon === 'mg') return 1000;
      if (birim === 'mg' && kanon === 'µg') return 1000;
      if (birim === 'mg/1000 kkal' && kanon === 'mg') return enerji / 1000;
      return null;                                   /* tanınmayan birim: eşleme yapılmaz */
    };
    const H = {};
    ['ek151', 'ek152'].forEach((t) => {
      const tb = T[t], r = satirBul(tb, ki.cins, ki.yas);
      if (!r) return;
      tb.c.forEach((c, j) => {
        const k = ONERI[t][c[0]], ar = aralik(r[j + 2]);
        if (!k || !ar || !O[k]) return;
        const x = ceviri(c[1], O[k].birim);
        if (x == null) return;
        H[k] = { a: ar[0] * x, b: ar[1] * x, tur: (tb.ref || [])[j] || '', enerjiye: c[1] === 'mg/1000 kkal' };
      });
    });
    ['ek154', 'ek155'].forEach((t) => {
      const tb = T[t], r = satirBul(tb, ki.cins, ki.yas);
      if (!r) return;
      tb.c.forEach((c, j) => {
        const k = UL[t][c[0]], v = r[j + 2];
        if (!k || typeof v !== 'number' || !O[k]) return;
        const x = ceviri(c[1], O[k].birim);
        if (x == null) return;
        (H[k] = H[k] || {}).ul = v * x;
        if (k === 'retinol' || k === 'folik') H[k].ulBicim = true;
      });
    });
    return H;
  }
  /* Makro dağılımı ve TÜBER "makro" / "diğer" tabloları */
  function makroHedef(ki) {
    const T = DA.data.tuber, r = satirBul(T.makro, ki.cins, ki.yas), d = satirBul(T.diger, ki.cins, ki.yas);
    const sayi = (x) => (typeof x === 'number' ? x : /^\d+(\.\d+)?$/.test(String(x)) ? parseFloat(x) : null);
    return {
      prot: r && aralik(r[2]), kh: r && aralik(r[3]), yag: r && aralik(r[4]), ala: r && aralik(r[5]), la: r && aralik(r[6]),
      epadha: d && sayi(d[2]), khG: d && sayi(d[4]), lif: d && sayi(d[5])
    };
  }

  /* ---- görünüm ---- */
  const yaz = (x) => DA.vb.yaz(x);
  /* Karşılama durumu: ekrandaki renk ve çıktıdaki söz aynı karardan çıksın */
  function durum(oran, tur, ust) {
    if (ust) return oran > 1 ? 'warn' : 'ok';
    if (oran >= 1) return 'ok';
    if (tur === 'AI') return 'info';
    return oran >= DUSUK ? 'warn' : 'bad';
  }
  function rozet(oran, tur, ust) {
    if (oran == null) return '—';
    return '<span class="badge ' + durum(oran, tur, ust) + '">%' + fmt(oran * 100, 0) + '</span>';
  }
  function miktar(o, x) {
    const eksik = x.n < x.N;
    return (eksik ? '≥ ' : '') + '<b>' + yaz(x.t) + '</b>' + DA.birim(o.birim);
  }

  /* Makro satırları: ekran ve çıktı aynı karardan beslenir.
     durum: 'alt' | 'ust' | 'uygun' | null (hedef ya da değer yok) */
  function makroSatirlar(A, ki) {
    const t = A.top, e = t.kcal.t, M = makroHedef(ki);
    const ep = (k, kat) => (e > 0 ? t[k].t * kat / e * 100 : null);
    const aralikYaz = (a) => (a ? (a[0] === a[1] ? fmt(a[0], 1) : fmt(a[0], 1) + '–' + fmt(a[1], 1)) : '—');
    const icinde = (x, a) => (x == null || !a ? null : x < a[0] ? 'alt' : a[0] !== a[1] && x > a[1] ? 'ust' : 'uygun');
    const ea = (k, kat) => { const x = ep(k, kat); return x == null ? '—' : '%' + fmt(x, 1); };
    const epadha = t.epa.n || t.dha.n ? (t.epa.t + t.dha.t) * 1000 : null;
    return [
      { ad: 'Protein (E%)', deger: ea('prot', 4), hedef: aralikYaz(M.prot), durum: icinde(ep('prot', 4), M.prot) },
      { ad: 'Karbonhidrat (E%)', deger: ea('kh', 4), hedef: aralikYaz(M.kh), durum: icinde(ep('kh', 4), M.kh) },
      { ad: 'Yağ (E%)', deger: ea('yag', 9), hedef: aralikYaz(M.yag), durum: icinde(ep('yag', 9), M.yag) },
      { ad: 'ALA (E%)', deger: ea('ala', 9), hedef: M.ala ? '≥ ' + aralikYaz(M.ala) : '—', durum: icinde(ep('ala', 9), M.ala) },
      { ad: 'LA (E%)', deger: ea('la', 9), hedef: M.la ? '≥ ' + aralikYaz(M.la) : '—', durum: icinde(ep('la', 9), M.la) },
      { ad: 'EPA + DHA (mg)', deger: epadha == null ? '—' : fmt(epadha, 0), hedef: M.epadha ? '≥ ' + fmt(M.epadha, 0) : '—',
        durum: icinde(epadha, M.epadha ? [M.epadha, M.epadha] : null) },
      { ad: 'Posa (g)', deger: t.lif.n ? (t.lif.n < t.lif.N ? '≥ ' : '') + fmt(t.lif.t, 1) : '—', hedef: M.lif ? '≥ ' + fmt(M.lif, 0) : '—',
        durum: icinde(t.lif.n ? t.lif.t : null, M.lif ? [M.lif, M.lif] : null) },
      { ad: 'Karbonhidrat (g)', deger: fmt(t.kh.t, 0), hedef: M.khG ? '≥ ' + fmt(M.khG, 0) : '—', durum: icinde(t.kh.t, M.khG ? [M.khG, M.khG] : null) }
    ];
  }
  const MAKRO_ROZET = { alt: '<span class="badge warn">altında</span>', ust: '<span class="badge warn">üstünde</span>', uygun: '<span class="badge ok">uygun</span>' };

  /* Enerji dağılımı tek çubukta: üç yüzdeyi tablodan okumak yerine oran bir
     bakışta. Genişlikler üçünün toplamına göre (enerji BLS'nin kendi
     katsayılarıyla hesaplandığı için toplam tam 100 olmayabilir); yazı
     gerçek E% değerini verir. */
  function makroYigin(t, e) {
    if (!(e > 0)) return '';
    const p = t.prot.t * 4 / e * 100, c = t.kh.t * 4 / e * 100, f = t.yag.t * 9 / e * 100, top = p + c + f;
    if (!(top > 0)) return '';
    const g = (x) => (x / top * 100).toFixed(1) + '%';
    return '<div class="makro-yigin mt-s" id="anYigin" role="img" aria-label="Enerji dağılımı: protein %' + fmt(p, 0) + ', karbonhidrat %' + fmt(c, 0) + ', yağ %' + fmt(f, 0) + '">' +
      '<i class="p" style="width:' + g(p) + '"></i><i class="c" style="width:' + g(c) + '"></i><i class="f" style="width:' + g(f) + '"></i></div>' +
      '<div class="makro-yigin-et tiny"><span class="p">Protein %' + fmt(p, 0) + '</span><span class="c">KH %' + fmt(c, 0) + '</span><span class="f">Yağ %' + fmt(f, 0) + '</span></div>';
  }

  function ozetKart(A, ki) {
    const t = A.top, e = t.kcal.t;
    return '<div class="card"><h2 style="margin-top:0">Enerji ve makro dağılımı</h2>' +
      '<div class="bls-ozet"><div class="stat"><div class="v">' + fmt(e, 0) + DA.birim('kcal') + '</div><div class="l">enerji</div></div>' +
      '<div class="stat"><div class="v">' + yaz(t.prot.t) + DA.birim('g') + '</div><div class="l">protein</div></div>' +
      '<div class="stat"><div class="v">' + yaz(t.yag.t) + DA.birim('g') + '</div><div class="l">yağ</div></div>' +
      '<div class="stat"><div class="v">' + yaz(t.kh.t) + DA.birim('g') + '</div><div class="l">KH</div></div></div>' +
      makroYigin(t, e) +
      '<div class="scrollx mt-s"><table class="t" id="anMakro"><thead><tr><th>Öge</th><th class="n">' + (A.G > 1 ? 'Ort.' : 'Menü') + '</th><th class="n">TÜBER</th><th class="n">Durum</th></tr></thead><tbody>' +
      makroSatirlar(A, ki).map((r) => '<tr><td>' + r.ad + '</td><td class="n">' + r.deger + '</td><td class="n muted">' + r.hedef + '</td><td class="n">' +
        (MAKRO_ROZET[r.durum] || '—') + '</td></tr>').join('') +
      '</tbody></table></div><p class="muted tiny" style="margin-bottom:0">E% genel katsayılarla (protein ve karbonhidrat 4, yağ ve ' +
      'yağ asitleri 9 kcal/g). TÜBER 2022 Ek 1.2 / 1.3 (makro referans alım aralıkları, AI).</p></div>';
  }

  /* Vitamin-mineral satırları: hedefi olan ögeler. Aralıklı hedefte (demir,
     çinko) renk üst uca göre, alt uca oran ayrıca yazılır. */
  function mikroSatirlar(A, H) {
    return A.O.filter((o) => H[o.k] && (H[o.k].a != null)).map((o) => {
      const h = H[o.k], x = A.top[o.k], veri = x.n > 0;
      const oranA = veri && h.a > 0 ? x.t / h.a : null, oranB = veri && h.b > 0 ? x.t / h.b : null;
      const tek = h.a === h.b, oran = tek ? oranA : oranB;
      return { o, h, x, veri, tek, oranA, oranB, oran, durum: oran == null ? null : durum(oran, h.tur, UST_HEDEF[o.k]),
        ul: !!(h.ul && veri && x.t > h.ul) };
    });
  }
  /* Biçime özel UL: hazır A vitamini (retinol) ve sentetik folik asit ayrı denetlenir */
  const bicimUl = (A, H) => ['retinol', 'folik'].filter((k) => H[k] && H[k].ul && A.top[k].n && A.top[k].t > H[k].ul)
    .map((k) => ({ k, o: A.O.find((x) => x.k === k), t: A.top[k].t, ul: H[k].ul }));
  const bicimYazi = (b) => b.o.ad + ' ' + yaz(b.t) + ' ' + b.o.birim + ': UL (' + yaz(b.ul) + ' ' + b.o.birim + ') aşıldı. Bu UL yalnız ' +
    (b.k === 'retinol' ? 'hazır A vitamini (retinol)' : 'sentetik folik asit') + ' içindir.';
  const hedefYazi = (h) => (h.a === h.b ? yaz(h.a) : yaz(h.a) + '–' + yaz(h.b));

  function mikroKart(A, ki, H, enerji) {
    const sat = mikroSatirlar(A, H).map((r) => {
      const o = r.o, x = r.x;
      const hedef = hedefYazi(r.h) + ' <span class="tiny">' + esc(r.h.tur) + '</span>';
      const ul = r.ul ? '<span class="badge bad" style="display:table;margin-left:auto">UL aşıldı</span>' : '';
      const yuzde = !r.veri ? '<span class="muted">veri yok</span>'
        : r.tek ? rozet(r.oranA, r.h.tur, UST_HEDEF[o.k]) : rozet(r.oranB, r.h.tur, UST_HEDEF[o.k]) +
          '<span class="tiny muted" style="display:block">alt uca %' + fmt(r.oranA * 100, 0) + '</span>';
      /* Hedef yüzdenin altında küçük yazılır: dört sütun 390 px'lik ekrana
         sığmıyor, yüzde sütunu kaydırmanın dışında kalıyordu. */
      /* Karşılama çubuğu: rozetteki yüzdeyi göz bir bakışta tarasın. Ölçek
         %0–150, çentik %100'de; renk rozetle aynı karardan (durum). */
      const cubuk = r.veri && r.oran != null ? '<span class="kars ' + r.durum + '" aria-hidden="true"><i style="width:' +
        (Math.min(1.5, r.oran) / 1.5 * 100).toFixed(1) + '%"></i></span>' : '';
      return '<tr data-k="' + o.k + '"><td>' + esc(o.ad) + cubuk + (x.n < x.N && r.veri ? '<span class="tiny muted" style="display:block">' + (x.N - x.n) + '/' + x.N + ' besinde veri yok</span>' : '') +
        '</td><td class="n">' + (r.veri ? miktar(o, x) : '—') + '</td><td class="n">' + yuzde + ul +
        '<span class="tiny muted" style="display:block">' + hedef + '</span></td></tr>';
    });
    const bicim = bicimUl(A, H).map((b) => '<div class="note bad" data-ul="' + b.k + '">' + esc(bicimYazi(b)) + '</div>').join('');
    const enerjiNot = A.O.some((o) => H[o.k] && H[o.k].enerjiye)
      ? 'Tiamin ve niasin hedefi enerjiye bağlıdır (TÜBER mg/1000 kkal): ' + fmt(enerji, 0) + ' kcal üzerinden. ' : '';
    return '<div class="card"><h2 style="margin-top:0">Vitamin ve mineraller</h2>' + bicim +
      '<div class="scrollx"><table class="t" id="anMikro"><thead><tr><th>Öge</th><th class="n">' + (A.G > 1 ? 'Ort.' : 'Menü') + '</th><th class="n">% · hedef</th></tr></thead><tbody>' +
      sat.join('') + '</tbody></table></div>' +
      '<p class="muted tiny" style="margin-bottom:0">' + enerjiNot + 'Hedef TÜBER 2022 Ek 1.5.1 / 1.5.2 (PRI ya da AI), UL Ek 1.5.4 / 1.5.5. ' +
      '“≥” bazı besinlerde o ögenin ölçülmediğini, toplamın en az bu kadar olduğunu söyler. %' + fmt(DUSUK * 100, 0) +
      ' altı kırmızı yalnız görüntü eşiğidir. AI’nin altındaki alım yetersizlik anlamına gelmez (mavi). Aralıklı hedefte (demir: ' +
      'menopoz öncesi/sonrası, çinko: fitat düzeyi) yüzde üst uca, parantezde alt uca göredir. Magnezyum ve niasin UL’si yalnız ' +
      'takviye biçimleri için olduğundan besinle karşılaştırılmaz.</p></div>';
  }

  function digerKart(A, H) {
    const sat = A.O.filter((o) => !(H[o.k] && H[o.k].a != null) && ['kcal', 'prot', 'yag', 'kh'].indexOf(o.k) < 0).map((o) => {
      const x = A.top[o.k];
      return '<tr><td>' + esc(o.ad) + '</td><td class="n">' + (x.n ? miktar(o, x) : '<span class="muted">veri yok</span>') +
        '</td><td class="n muted tiny">' + x.n + '/' + x.N + '</td></tr>';
    });
    return '<details class="acc"><summary>Öteki ögeler (şekerler, yağ asitleri, amino asitler…)</summary><div class="body">' +
      '<table class="t"><thead><tr><th>Öge</th><th class="n">Menü</th><th class="n">veri</th></tr></thead><tbody>' + sat.join('') +
      '</tbody></table></div></details>';
  }

  const ortNot = (A) => (A.G > 1 ? ' Günlük ortalama (' + A.G + ' gün).' : '');
  function ogunKart(A) {
    const e = A.top.kcal.t;
    return '<details class="acc"><summary>Öğünlere göre</summary><div class="body"><div class="scrollx"><table class="t" id="anOgun"><thead><tr>' +
      '<th>Öğün</th><th class="n">kcal</th><th class="n">%</th><th class="n">P</th><th class="n">KH</th><th class="n">Y</th></tr></thead><tbody>' +
      A.ogun.map((o) => '<tr><td>' + esc(o.og) + '</td><td class="n">' + fmt(o.x.kcal, 0) + '</td><td class="n">' +
        (e > 0 ? '%' + fmt(o.x.kcal / e * 100, 0) : '—') + '</td><td class="n">' + fmt(o.x.prot, 1) + '</td><td class="n">' +
        fmt(o.x.kh, 1) + '</td><td class="n">' + fmt(o.x.yag, 1) + '</td></tr>').join('') +
      '</tbody></table></div><p class="muted tiny" style="margin-bottom:0">Makrolar gram.' + ortNot(A) + '</p></div></details>';
  }
  function grupKart(A) {
    const e = A.top.kcal.t;
    return '<details class="acc"><summary>Besin gruplarına göre</summary><div class="body"><div class="scrollx"><table class="t" id="anGrup"><thead><tr>' +
      '<th>Grup</th><th class="n">kcal</th><th class="n">%</th><th class="n">P (g)</th></tr></thead><tbody>' +
      A.grup.map((g) => '<tr><td><span class="gnokta grp-' + DA.besinIkonAdi(g.ad) + '" aria-hidden="true"></span>' + esc(g.ad) + (g.kaynak ? '<span class="tiny muted" style="display:block">' + esc(g.kaynak) + ' · ' + g.n + ' besin</span>' : '') +
        '</td><td class="n">' + fmt(g.kcal, 0) + '</td><td class="n">' + (e > 0 ? '%' + fmt(g.kcal / e * 100, 0) : '—') + '</td><td class="n">' +
        fmt(g.prot, 1) + '</td></tr>').join('') +
      '</tbody></table></div><p class="muted tiny" style="margin-bottom:0">Her kaynağın kendi grubu: BLS ana grupları, uygulama listesinin ' +
      'kategorileri. TürKomp dosyasında grup bilgisi yok.' + ortNot(A) + '</p></div></details>';
  }

  /* Bir ögeye hangi besin ne kadar katkı veriyor (BeBiS "sıralama grafiği") */
  let katkiOge = 'kcal';
  /* Toplu analizde aynı besin birkaç güne dağılır: tek satırda, günlük
     ortalama gramıyla ve kaç günde yendiğiyle gösterilir. */
  function birlestir(l, G) {
    const idx = {}, out = [];
    l.forEach((s) => {
      let x = idx[s.id];
      if (!x) { x = idx[s.id] = { ad: s.ad, g: 0, gunler: {}, v: {} }; out.push(x); }
      x.g += s.g / G; x.gunler[s.gun] = true;
      Object.keys(s.v).forEach((a) => { x.v[a] = (x.v[a] || 0) + s.v[a]; });
    });
    return out;
  }
  function katkiHtml(A) {
    const o = A.O.find((x) => x.k === katkiOge) || A.O[0], t = A.top[o.k].t;
    const kaynak = A.G > 1 ? birlestir(A.satirlar, A.G) : A.satirlar;
    const l = kaynak.filter((s) => typeof s.v[o.k] === 'number' && s.v[o.k] > 0).sort((a, b) => b.v[o.k] - a.v[o.k]);
    if (!l.length) return '<p class="muted small" id="anKatkiBos">Menüde bu öge için veri olan besin yok.</p>';
    return '<div class="list" id="anKatkiListe">' + l.map((s) => {
      const p = t > 0 ? s.v[o.k] / t : 0;
      const alt = A.G > 1 ? 'ort. ' + fmt(s.g, 0) + ' g/gün · ' + Object.keys(s.gunler).length + '/' + A.G + ' gün' : esc(s.og) + ' · ' + fmt(s.g, 0) + ' g';
      return '<div class="li" style="display:block"><div class="row between"><span class="small">' + esc(s.ad) + ' <span class="muted tiny">' +
        alt + '</span></span><span class="small"><b>' + yaz(s.v[o.k]) + '</b> ' + esc(o.birim) +
        ' · %' + fmt(p * 100, 0) + '</span></div><div class="bar ince"><i style="width:' + Math.min(100, p * 100) + '%"></i></div></div>';
    }).join('') + '</div>';
  }
  function katkiKart(A) {
    return '<div class="card"><h2 style="margin-top:0">Katkı sıralaması</h2><label class="fld"><span>Öge</span>' +
      '<select data-change="analizKatki" aria-label="Katkısı gösterilecek öge">' + A.O.map((o) => '<option value="' + o.k + '"' +
        (o.k === katkiOge ? ' selected' : '') + '>' + esc(o.ad) + '</option>').join('') + '</select></label>' +
      '<div id="anKatki">' + katkiHtml(A) + '</div></div>';
  }

  /* Düşük ögeler: PRI'nin %70'i altında kalanlar ve onları en yoğun veren besinler */
  function dusukler(A, H) {
    return A.O.filter((o) => { const h = H[o.k], x = A.top[o.k];
      return h && h.tur === 'PRI' && h.a > 0 && x.n === x.N && x.N > 0 && x.t / h.a < DUSUK; });
  }
  function oneriKart(A, H) {
    const d = dusukler(A, H);
    if (!d.length) return '';
    return '<div class="card"><h2 style="margin-top:0">Düşük kalan ögeler</h2><p class="muted small">PRI’nin %' + fmt(DUSUK * 100, 0) +
      '’inden az ve menünün bütün besinlerinde ölçülmüş ögeler. Hangi besinlerden karşılanabileceğini görmek için dokun.</p>' +
      '<div class="chips">' + d.map((o) => '<button class="chip" data-act="analizOneri" data-k="' + o.k + '">' + esc(o.ad) + ' · %' +
        fmt(A.top[o.k].t / H[o.k].a * 100, 0) + '</button>').join('') + '</div></div>';
  }
  /* Kaynak besinler: 100 kcal başına en yoğun olanlar. Karışık yemekler (BLS X, Y)
     öneri olarak anlamsız; 10 kcal altı (çay, su) sıralamada zaten yok. */
  function kaynakBesinler(k, n) {
    const out = [];
    DA.vb.kaynaklar().filter((T) => T.veri()).forEach((T) => {
      const anahtar = T.id === 'bls' ? k : TK[k];
      if (!anahtar || !DA.vb.indeks(T).K[anahtar]) return;
      const B = T.veri(), hepsi = B.b.map((r, i) => i).filter((i) => T.id !== 'bls' || 'XY'.indexOf(B.b[i][0][0]) < 0);
      DA.vb.sirala(hepsi, anahtar, 'cok', 'kcal', T).slice(0, n).forEach((x) => {
        const r = B.b[x[0]];
        out.push({ T, r, kcal100: x[1], g100: DA.vb.sayi(DA.vb.deger(r, anahtar, T)) });
      });
    });
    return out;
  }
  DA.actions.analizOneri = (el) => {
    const k = el.dataset.k, o = ogeler().find((x) => x.k === k);
    if (!o) return;
    const l = kaynakBesinler(k, 10);
    DA.sheet(o.ad + ' — kaynak besinler', l.length ? '<p class="muted small">100 kcal başına en çok ' + esc(o.ad.toLowerCase()) +
      ' veren besinler (karışık yemekler hariç). Sağda 100 g’daki miktar.</p>' + DA.vb.kaynaklar().filter((T) => T.veri()).map((T) => {
        const b = l.filter((x) => x.T === T);
        return b.length ? '<div class="sect">' + esc(T.ad) + '</div><div class="list" data-kaynak="' + T.id + '">' + b.map((x) =>
          '<a class="li chev" href="#/' + T.rota + '/' + esc(x.r[0]) + '"><span class="grow"><div class="t">' + esc(x.r[1]) + '</div>' +
          '<div class="s">100 kcal’de ' + yaz(x.kcal100) + ' ' + esc(o.birim) + '</div></span><span class="end"><b>' + yaz(x.g100) + '</b> ' +
          esc(o.birim) + '</span></a>').join('') + '</div>' : '';
      }).join('') : '<p class="muted">Bu öge için veri bankasında sıralanabilir besin yok.</p>');
  };
  /* Ekrandaki menü görünümde saklanır; adresten okumak "#analiz/x" ile
     "#/analiz/x" yazımlarında farklı sonuç veriyordu. Son ziyaretlerden
     açılan adreste virgül %2C olarak gelir; karşılaştırma çözülmüş adresle. */
  let aktifMenu = null;
  const adres = () => { try { return decodeURIComponent(location.hash.replace(/^#\/?/, '')); } catch (e) { return ''; } };
  const buradaMi = (on) => adres() === on;
  /* "a,b,c" → menüler: sıra korunur, yinelenen ve bulunamayan atılır */
  function menuleriBul(p) {
    const S = DA.state(), gor = {}, L = [];
    String(p || '').split(',').forEach((id) => {
      if (!id || gor[id]) return;
      gor[id] = true;
      const m = (S.menus || []).find((x) => x.id === id);
      if (m) L.push(m);
    });
    return L;
  }
  /* Kıyas kişisi: danışana bağlı ilk menüden, yoksa ilk menünün kuralıyla
     (profil, seçim). Menüler farklı danışanlara bağlıysa ekran uyarır. */
  function kisiToplu(L) {
    const S = DA.state(), bagli = L.find((m) => m.c && (S.clients || []).some((c) => c.id === m.c));
    return kisi(bagli || L[0]);
  }
  const danisanlar = (L) => L.map((m) => m.c).filter((c, i, a) => c && a.indexOf(c) === i);
  /* Enerji hedefi (tiamin, niasin): hedefi olan ilk menü, yoksa genel hedef, yoksa alım */
  function enerjiHedefi(L, A) {
    const tm = L.find((m) => m.target && m.target.kcal > 0), tg = (tm && tm.target) || DA.state().targets || {};
    return tg.kcal > 0 ? tg.kcal : A.top.kcal.t;
  }
  DA.live.analizKatki = (el) => {
    katkiOge = el.value;
    const L = menuleriBul(aktifMenu);
    const d = DA.$('#anKatki');
    if (L.length && d) d.innerHTML = katkiHtml(hesapla(L));
  };
  DA.forms.analizKisi = (f) => {
    const d = DA.formData(f), yas = DA.num(d.yas);
    if (!(d.cins === 'E' || d.cins === 'K') || !(yas >= 2 && yas <= 120)) return DA.toast('Cinsiyet ve 2–120 arası yaş gir');
    DA.state().ui.analiz = { cins: d.cins, yas: Math.floor(yas) };
    DA.save(); DA.render(true);
  };
  function kisiFormu() {
    return '<div class="card"><h2 style="margin-top:0">Kıyas için kişi</h2><p class="muted small">Menü bir danışana bağlı değil ve profilde yaş yok. ' +
      'TÜBER referansı yaşa ve cinsiyete göre seçilir.</p><form data-form="analizKisi"><div class="grid2">' +
      '<label class="fld"><span>Cinsiyet</span><select name="cins"><option value="K">Kadın</option><option value="E">Erkek</option></select></label>' +
      '<label class="fld"><span>Yaş</span><input type="text" inputmode="decimal" name="yas" required></label></div>' +
      '<button class="btn block">Karşılaştır</button></form></div>';
  }

  /* Ortak öge listesi BLS'den, referanslar TÜBER'den, uygulama besinlerinin
     mikro paneli TÜBER porsiyon tablosundan gelir; menüdeki TürKomp besini
     için cihazdaki kayıt okunur. Ekran da çıktı da aynı hazırlığı ister. */
  const GEREK = ['bls', 'blsSozluk', 'tuber', 'porsiyonBesin'];
  function hazirla(L, on, baslik, geri) {
    const vb = DA.vb.gerekenler(L);
    if (DA.hazir(GEREK) && !vb.length) return null;
    return { title: baslik, tab: 'besin', back: geri, noRecent: true,
      html: DA.iskelet('belge', 'Analiz hazırlanıyor'),
      mount() {
        DA.need(GEREK).then(() => DA.vb.yukle(vb)).then(() => { DA.foodsInvalidate(); if (buradaMi(on)) DA.render(true); })
          .catch(() => DA.toast('Analiz verisi yüklenemedi'));
      } };
  }
  /* Çoklu analizde tarih aralığı: menüler tarih sırasıyla gelmeyebilir */
  function tarihAraligi(L) {
    const t = L.map((m) => m.date).filter(Boolean).sort();
    if (!t.length) return '';
    return t[0] === t[t.length - 1] ? DA.fdate(t[0]) : DA.fdate(t[0]) + ' – ' + DA.fdate(t[t.length - 1]);
  }
  const danisanAdi = (m) => { const c = m.c && (DA.state().clients || []).find((x) => x.id === m.c); return c ? c.name : (m.client || ''); };
  /* Kapsam uyarıları: ekranda not, çıktıda düz cümle */
  function kapsamMetni(A) {
    const say = (k) => A.satirlar.filter((s) => s.kaynak === k).length, yok = say('yok'), uyg = say('uygulama'), bil = say('bilinmiyor');
    return {
      bil: bil ? bil + ' besin listede bulunamadı (silinmiş olabilir); hesaba katılmadı.' : '',
      yok: yok ? yok + ' besinin veri bankası bu cihazda yok (TürKomp yüklenmemiş olabilir); yalnız makroları sayıldı.' : '',
      uyg: uyg ? uyg + ' besin uygulamanın kendi listesinden: vitamin ve minerallerin çoğu bu besinlerde yok. Tam analiz için BLS ya da TürKomp besini seç.' : ''
    };
  }
  const kisiYazi = (ki) => (ki.cins === 'K' ? 'Kadın' : 'Erkek') + ', ' + ki.yas + ' yaş — ' + ki.kaynak;

  DA.views.analiz = (parts) => {
    /* istenen: yinelenen kimlik bir kez sayılır, yoksa "bulunamadı" sayısı şişer */
    const on = parts[0] || '', istenen = new Set(on.split(',').filter(Boolean)).size, L = menuleriBul(on), m = L[0];
    if (!m) return { title: 'Besin analizi', back: 'menu', html: DA.emptyState('menu', { baslik: 'Menü bulunamadı', aciklama: 'Menü silinmiş olabilir.', eylem: { href: '#/menu', etiket: 'Menülere dön', ico: 'menu' } }) };
    const toplu = L.length > 1, geri = toplu ? 'menu' : 'menu/' + m.id;
    const bekle = hazirla(L, 'analiz/' + on, 'Besin analizi', geri);
    if (bekle) return bekle;
    aktifMenu = on;
    const A = hesapla(L);
    const bas = toplu
      ? '<p class="muted small" style="margin-top:0" id="anToplu">' + L.length + ' menünün günlük ortalaması · ' + esc(tarihAraligi(L)) +
        (L.every((x) => x.tur === 'geri') ? ' · geriçağırma' : '') + '</p>' +
        '<details class="acc"><summary>Analize giren menüler</summary><div class="body"><div class="list">' + L.map((x) =>
          '<a class="li chev" href="#/menu/' + esc(x.id) + '"><span class="grow"><div class="t">' + esc(x.title) + '</div><div class="s">' +
          esc(DA.fdate(x.date)) + ' · ' + fmt(DA.foods.toplam(x).kcal, 0) + ' kcal</div></span></a>').join('') + '</div></div></details>'
      : '<p class="muted small" style="margin-top:0">' + esc(m.title) + ' · ' + esc(DA.fdate(m.date)) + (m.tur === 'geri' ? ' · 24 saatlik geriçağırma' : '') + '</p>';
    const kayip = istenen > L.length ? '<div class="note warn" id="anKayip">' + (istenen - L.length) + ' menü bulunamadı (silinmiş olabilir); ortalama ' +
      L.length + ' menüyle hesaplandı.</div>' : '';
    const farkli = danisanlar(L).length > 1 ? '<div class="note warn" id="anFarkli">Menüler farklı danışanlara bağlı. Kıyas ilk bağlı danışana göre.</div>' : '';
    if (!A.N) {
      return { title: 'Besin analizi', tab: 'besin', back: geri, html: bas + DA.emptyState('menu', {
        baslik: 'Menüde besin yok', aciklama: 'Analiz için menüye besin ekle. BLS ve TürKomp besinleri vitamin ve mineralleriyle gelir.',
        eylem: { href: '#/menu/' + m.id, etiket: 'Menüye dön', ico: 'menu' } }) };
    }
    const ki = kisiToplu(L), K = kapsamMetni(A);
    const kapsam = (K.bil ? '<div class="note warn" id="anBil">' + esc(K.bil) + '</div>' : '') +
      (K.yok ? '<div class="note warn" id="anYok">' + esc(K.yok) + '</div>' : '') +
      (K.uyg ? '<div class="note" id="anUyg">' + esc(K.uyg) + '</div>' : '');
    const enerji = enerjiHedefi(L, A);
    const H = ki ? hedefler(ki, enerji) : {};
    const kiHtml = ki ? '<p class="muted small" id="anKisi">Kıyas: ' + esc(kisiYazi(ki)) + ' · TÜBER 2022</p>' : '';
    const yetersizYas = ki && ki.yas < 2 ? '<div class="note warn">TÜBER Ek 1.5 2 yaştan başlar; 2 yaş altı için bebek tablolarına bak.</div>' : '';
    return {
      title: toplu ? 'Toplu besin analizi' : 'Besin analizi', tab: 'besin', back: geri, ico: 'bars',
      html: bas + kayip + farkli + kiHtml + kapsam + yetersizYas +
        (ki && ki.yas >= 2 ? ozetKart(A, ki) + mikroKart(A, ki, H, enerji) + oneriKart(A, H) : kisiFormu()) +
        katkiKart(A) + ogunKart(A) + grupKart(A) + digerKart(A, H) +
        '<a class="btn block mt" href="#/yazdir/analiz/' + esc(on) + '">' + DA.icon('share') + ' Analiz raporu (PDF / Paylaş)</a>' +
        '<p class="muted tiny center">Besin değerleri: BLS 4.0 (Max Rubner-Institut 2025), TürKomp (cihaza yüklenen dosya), ' +
        'uygulama listesi (TÜBER 2022 Ek 2.3.1 ve yaklaşık ortalamalar). Referans: TÜBER 2022.</p>'
    };
  };

  /* ---- yazdırma (#/yazdir/analiz/<menü>[,<menü>…]) ----
     Kâğıt çoğu zaman gri tonlu basılır: durum renkle değil sözle yazılır.
     Puntolar pt (.printdoc kuralı). */
  const DURUM_SOZ = { ok: 'yeterli', warn: 'hedefin altında', bad: 'düşük', info: 'AI altında' };
  const UST_SOZ = { ok: 'üst sınırın altında', warn: 'üst sınırı aşıyor' };
  const MAKRO_SOZ = { alt: 'altında', ust: 'üstünde', uygun: 'uygun' };
  const ac = (k) => DA.cikti.acik('analiz', k);
  DA.views._printAnaliz = (parts) => {
    const on = parts[0] || '', L = menuleriBul(on), m = L[0];
    if (!m) return { title: 'Yazdır', back: 'menu', html: DA.bulunamadi('Menü bulunamadı', '#/menu', 'Menülere dön', 'menu') };
    const bekle = hazirla(L, 'yazdir/analiz/' + on, 'Yazdır', 'analiz/' + on);
    if (bekle) return bekle;
    const A = hesapla(L), toplu = L.length > 1, ki = kisiToplu(L), K = kapsamMetni(A), enerji = enerjiHedefi(L, A);
    const H = ki ? hedefler(ki, enerji) : {}, kiyas = ki && ki.yas >= 2;
    const ad = danisanAdi(L.find((x) => x.c) || m);
    const alt = (toplu ? L.length + ' günün ortalaması · ' + tarihAraligi(L) : m.title + ' · ' + DA.fdate(m.date) + (m.tur === 'geri' ? ' · 24 saatlik geriçağırma' : '')) +
      (ad ? ' · ' + ad : '');
    const tablo = (bas, govde, sinif) => '<table' + (sinif ? ' class="' + sinif + '"' : '') + '><thead><tr>' + bas.map((x, i) => '<th' + (i ? ' class="n"' : '') + '>' + x + '</th>').join('') +
      '</tr></thead><tbody>' + govde + '</tbody></table>';
    const sat = (h) => '<tr>' + h.map((x, i) => '<td' + (i ? ' class="n"' : '') + '>' + x + '</td>').join('') + '</tr>';
    const e = A.top.kcal.t, t = A.top;
    let govde = '';
    if (!kiyas) govde += '<div class="sat" id="anYzKisiYok">Kıyas için yaş ve cinsiyet yok: TÜBER karşılaştırması yapılmadı.</div>';
    govde += '<div class="sat">Enerji <b>' + fmt(e, 0) + ' kcal</b> · protein ' + yaz(t.prot.t) + ' g · yağ ' + yaz(t.yag.t) + ' g · karbonhidrat ' + yaz(t.kh.t) + ' g</div>';
    if (kiyas && ac('makro')) {
      govde += '<div class="blok"><h3>Enerji ve makro dağılımı</h3>' + tablo(['Öge', toplu ? 'Ortalama' : 'Menü', 'TÜBER', 'Durum'],
        makroSatirlar(A, ki).map((r) => sat([r.ad, r.deger, r.hedef, MAKRO_SOZ[r.durum] || '—'])).join('')) + '</div>';
    }
    if (kiyas && ac('mikro')) {
      const rs = mikroSatirlar(A, H);
      /* Dört sütun, ikinci satırlar <br> ile: beş sütunlu tablo telefondaki
         önizlemede sağdan taşıyordu (sayı hücreleri satır kırmaz). */
      govde += '<div class="blok" id="anYzMikro"><h3>Vitamin ve mineraller</h3>' + tablo(['Öge', 'Miktar', 'Hedef', 'Durum'],
        rs.map((r) => {
          const soz = !r.veri ? 'veri yok' : (UST_HEDEF[r.o.k] ? UST_SOZ : DURUM_SOZ)[r.durum];
          return '<tr data-k="' + r.o.k + '">' + [esc(r.o.ad), r.veri ? (r.x.n < r.x.N ? '≥ ' : '') + yaz(r.x.t) + ' ' + esc(r.o.birim) : '—',
            hedefYazi(r.h) + ' ' + esc(r.o.birim) + '<br><span class="ince">' + esc(r.h.tur) + '</span>',
            (r.oran == null ? '' : '%' + fmt(r.oran * 100, 0) + '<br>') + soz + (r.ul ? '<br><b>UL aşıldı</b>' : '')]
            .map((x, i) => '<td' + (i === 3 ? ' class="n sarar"' : i ? ' class="n"' : '') + '>' + x + '</td>').join('') + '</tr>';
        }).join('')) +
        bicimUl(A, H).map((b) => '<div class="sat" data-ul="' + b.k + '"><b>Uyarı:</b> ' + esc(bicimYazi(b)) + '</div>').join('') + '</div>';
    }
    if (ac('ogun') && A.ogun.length) {
      /* Başlıklar kısa: altı sütun telefondaki önizlemeye ancak sığıyor */
      govde += '<div class="blok"><h3>Öğünlere göre <span class="ince">makrolar gram' + (toplu ? ', günlük ortalama' : '') + '</span></h3>' +
        tablo(['Öğün', 'kcal', '%', 'P', 'KH', 'Y'], A.ogun.map((o) => sat([esc(o.og), fmt(o.x.kcal, 0),
          e > 0 ? '%' + fmt(o.x.kcal / e * 100, 0) : '—', fmt(o.x.prot, 1), fmt(o.x.kh, 1), fmt(o.x.yag, 1)])).join('')) + '</div>';
    }
    if (ac('grup') && A.grup.length) {
      govde += '<div class="blok" id="anYzGrup"><h3>Besin gruplarına göre <span class="ince">protein gram</span></h3>' + tablo(['Grup', 'kcal', '%', 'P'],
        A.grup.map((g) => sat([esc(g.ad) + (g.kaynak ? ' (' + esc(g.kaynak) + ')' : ''), fmt(g.kcal, 0), e > 0 ? '%' + fmt(g.kcal / e * 100, 0) : '—',
          fmt(g.prot, 1)])).join('')) + '</div>';
    }
    if (ac('besin')) {
      govde += toplu
        ? '<div class="blok" id="anYzBesin"><h3>Analize giren günler</h3>' + tablo(['Menü', 'Tarih', 'kcal'], L.map((x) =>
          sat([esc(x.title), esc(DA.fdate(x.date)), fmt(DA.foods.toplam(x).kcal, 0)])).join('')) + '</div>'
        : '<div class="blok" id="anYzBesin"><h3>Besinler</h3>' + tablo(['Besin', 'Miktar', 'kcal'], A.ogun.map((o) =>
          '<tr class="mh"><td colspan="3">' + esc(o.og) + '</td></tr>' + A.satirlar.filter((s) => s.og === o.og).map((s2) =>
            sat([esc(s2.ad) + (s2.kaynak === 'bls' ? ' (BLS)' : s2.kaynak === 'turkomp' ? ' (TürKomp)' : ''), fmt(s2.g, 0) + ' g', fmt(s2.v.kcal || 0, 0)])).join('')).join('')) + '</div>';
    }
    const notlar = [K.bil, K.yok, K.uyg].filter(Boolean).concat(kiyas ? ['“≥”: bazı besinlerde ölçülmemiş öge; toplam en az bu kadardır. ' +
      'AI altındaki alım yetersizlik anlamına gelmez. “Düşük”: PRI’nin %' + fmt(DUSUK * 100, 0) + '’inden az (görüntü eşiği). ' +
      'Magnezyum ve niasin UL’si yalnız takviye biçimleri için olduğundan besinle karşılaştırılmadı.'] : []);
    return {
      title: 'PDF / Paylaş', tab: 'besin', back: 'analiz/' + on,
      html: '<div class="noprint grid2 mb"><button class="btn block" data-act="doPrint">PDF olarak kaydet / yazdır</button>' +
        '<a class="btn ghost block" href="#/analiz/' + esc(on) + '">Analize dön</a></div>' +
        DA.cikti.panel('analiz', [['makro', 'Enerji ve makro'], ['mikro', 'Vitamin ve mineral'], ['ogun', 'Öğünler'], ['grup', 'Besin grupları'],
          ['besin', toplu ? 'Günler' : 'Besin listesi']].filter((b) => kiyas || (b[0] !== 'makro' && b[0] !== 'mikro'))) +
        '<div class="printdoc" id="anYazdir">' + DA.antet() + '<h2>' + (toplu ? 'Toplu besin analizi' : 'Besin analizi') + '</h2>' +
        '<div class="alt">' + esc(alt) + '</div>' +
        (kiyas ? '<div class="alt">Kıyas: ' + esc(kisiYazi(ki)) + ' · TÜBER 2022 (Ek 1.2/1.3, 1.5.1/1.5.2; UL Ek 1.5.4/1.5.5)</div>' : '') +
        govde + (notlar.length ? '<div class="blok"><h3>Notlar</h3>' + notlar.map((x) => '<div class="sat">' + esc(x) + '</div>').join('') + '</div>' : '') +
        DA.dipnot('besin değerleri veri bankası ortalamalarıdır; analiz bireysel tıbbi değerlendirmenin yerine geçmez.',
          'BLS 4.0 (Max Rubner-Institut 2025)' + (A.satirlar.some((x) => x.kaynak === 'turkomp') ? ', TürKomp' : '') + '; TÜBER 2022') + '</div>'
    };
  };

  /* Testler için */
  DA.analiz = { hesapla, hedefler, makroHedef, kisi, kisiToplu, satirBul, vektor, kaynakBesinler, dusukler, rozet, durum, menuleriBul, TK };
})();
