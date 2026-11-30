/* Danışan takibi (veriler yalnızca bu cihazda saklanır) */
(function () {
  'use strict';
  const { esc, fmt, num, uid } = DA;
  const clients = () => DA.state().clients;
  /* Tarihsiz ölçüm sıralamayı çökertmesin: eski ya da elle düzenlenmiş
     veride tek bir tarihsiz kayıt ana sayfayı ve danışan listesini
     "Bir şeyler ters gitti"ye düşürüyordu. Tarihsiz kayıt başa dizilir. */
  const sortedMeas = (c) => DA.tarihSirali(c.meas);
  const age = (c) => {
    if (c.bdate && DA.growth) { const mo = DA.growth.months(c.bdate); if (isFinite(mo)) return Math.floor(mo / 12); }
    return c.birth ? new Date().getFullYear() - c.birth : null;
  };

  /* ---- pediatrik izlem: her ölçüm için WHO z-skoru ve büyüme eğrisinde seyir ---- */
  function pediatric(c, m) {
    if (!c.bdate || !DA.growth) return '';
    if (!DA.data.growth) { DA.need(['growth']).then(() => DA.render(true)).catch(() => {});
      return DA.iskelet('grafik', 'Büyüme eğrileri yükleniyor'); }
    const G = DA.growth;
    const pts = m.map((x) => {
      const mo = G.months(c.bdate, x.d);
      const h = x.h || c.h;
      if (!isFinite(mo) || mo < 0 || mo > 228) return null;
      return { mo, d: x.d, w: x.w || null, h: h || null, bmi: (x.w && h) ? x.w / Math.pow(h / 100, 2) : null };
    }).filter(Boolean);
    if (!pts.length) return '';
    const lastP = pts[pts.length - 1];
    if (lastP.mo > 228) return '';

    const ind = lastP.bmi ? 'bmi' : (lastP.w ? 'wfa' : 'hfa');
    const rows = [];
    [['wfa', 'w'], ['hfa', 'h'], ['bmi', 'bmi']].forEach((pair) => {
      const k = pair[0], val = lastP[pair[1]];
      if (!val) return;
      if (!G.lms(k, c.sex, lastP.mo)) return;
      const z = G.z(k, c.sex, lastP.mo, val), ct = G.cat(k, z, lastP.mo);
      rows.push('<div class="res"><span class="l">' + esc(G.IND[k].t) + '</span><span class="v">z = ' + fmt(z, 2) +
        '<span class="sub">' + G.pct(z) + ' persentil · ' + esc(ct[0]) + '</span></span></div>');
    });
    if (!rows.length) return '';

    const key = ind === 'bmi' ? 'bmi' : ind === 'wfa' ? 'w' : 'h';
    const trail = pts.map((x) => ({ mo: x.mo, v: x[key] })).filter((x) => isFinite(x.v));
    const lastV = trail.length ? trail[trail.length - 1].v : NaN;
    /* WHO eğrileri 0–5 yaş ve 5–19 yaş olarak ayrıdır; eğride yalnızca aynı pencereye düşen ölçümler çizilir */
    const lo = lastP.mo <= 60 ? 0 : 61, hi = lastP.mo <= 60 ? 60 : 228;
    const shown = trail.filter((x) => x.mo >= lo && x.mo <= hi).length;
    const chartHtml = isFinite(lastV) ? G.chart(ind, c.sex, lastP.mo, lastV, trail) : '';
    const yil = Math.floor(lastP.mo / 12), ay = lastP.mo % 12;
    const yas = yil + ' yaş' + (ay ? ' ' + ay + ' ay' : '');
    return '<div class="card"><div class="row between mb"><h2 style="margin:0">Büyüme persentili (WHO)</h2>' +
      '<span class="badge info">Ölçümde ' + yas + '</span></div>' +
      rows.join('') + chartHtml +
      '<p class="muted tiny center" style="margin-bottom:0">' +
      (shown > 1 ? 'Kesikli mavi çizgi bu danışanın ' + shown + ' ölçümlük seyri (' + esc(G.IND[ind].t) + ').' : 'Tek ölçüm — seyir için en az iki ölçüm gerekir.') +
      (shown < trail.length ? ' ' + (trail.length - shown) + ' eski ölçüm bu eğrinin yaş aralığı dışında kaldı.' : '') + '</p></div>';
  }

  function yuvarlakAdim(aralik, bolum) {
    const ham = aralik / bolum, us = Math.pow(10, Math.floor(Math.log10(ham))), k = ham / us;
    return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 2.5 ? 2.5 : k <= 5 ? 5 : 10) * us;
  }
  function chartSvg(points, unit, hedef) {
    if (points.length < 2) return '<div class="muted small center" style="padding:14px 0">Grafik için en az 2 ölçüm gerekli.</div>';
    const W = 320, H = 150, pl = 34, pr = 10, pt = 10, pb = 22;
    const ys = points.map((p) => p.y);
    /* Hedef çizgisi ölçümlerin dışında kalabilir; ölçek onu da kapsamalı. */
    if (hedef > 0) ys.push(hedef);
    const lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys), pad = Math.max((hi - lo) * 0.2, 0.5);
    /* Eksen yuvarlak sayılarda: aralık üçe bölünüyordu, etiketler 75,3 ve
       70,7 gibi ara değerlerdi; ölçülen kiloyla gözle karşılaştırılamıyordu.
       Adım 1–2–2,5–5 × 10ⁿ, uçlar adımın katına genişler. */
    const adim = yuvarlakAdim(hi - lo + 2 * pad, 3);
    const y0 = Math.floor((lo - pad) / adim) * adim, y1 = Math.ceil((hi + pad) / adim) * adim;
    const t0 = points[0].t, t1 = points[points.length - 1].t || t0 + 1;
    const X = (t) => pl + (t1 === t0 ? 0 : (t - t0) / (t1 - t0)) * (W - pl - pr), Y = (v) => pt + (1 - (v - y0) / (y1 - y0)) * (H - pt - pb);
    let g = '';
    const ondalik = (String(+adim.toFixed(6)).split('.')[1] || '').length, n = Math.round((y1 - y0) / adim);
    for (let i = 0; i <= n; i++) { const v = y0 + adim * i, y = Y(v); g += '<line class="grid" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y + '" y2="' + y + '"/><text x="' + (pl - 4) + '" y="' + (y + 3) + '" text-anchor="end">' + fmt(v, ondalik) + '</text>'; }
    const path = points.map((p, i) => (i ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join(' ');
    const dots = points.map((p) => '<circle class="dot" cx="' + X(p.t).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="3.5"/>').join('');
    const fd = (t) => new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
    const hl = hedef > 0
      ? '<line class="hedef" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(hedef).toFixed(1) + '" y2="' + Y(hedef).toFixed(1) + '"/>' +
        '<text class="hedefe" x="' + (W - pr) + '" y="' + (Y(hedef) - 4).toFixed(1) + '" text-anchor="end">hedef ' + fmt(hedef, 1) + '</text>'
      : '';
    const etiket = 'Ölçüm grafiği (' + unit + ')' + (hedef > 0 ? ', hedef ' + fmt(hedef, 1) + ' ' + unit : '');
    /* Çizginin altı hafif dolgu (seyir alan olarak okunur), son ölçüm
       değeri noktanın yanında: eksen etiketinden kestirmek gerekmesin. */
    const son = points[points.length - 1], ilkX = X(points[0].t).toFixed(1), sonX = X(son.t).toFixed(1), taban = (H - pb).toFixed(1);
    const alan = '<path class="alan" d="' + path + ' L' + sonX + ' ' + taban + ' L' + ilkX + ' ' + taban + ' Z"/>';
    const sonY = Y(son.y), sonEt = '<text class="son" x="' + sonX + '" y="' + (sonY < pt + 14 ? sonY + 16 : sonY - 8).toFixed(1) + '" text-anchor="end">' + fmt(son.y, 1) + '</text>';
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(etiket) + '">' + g + hl +
      alan + '<path class="ln" d="' + path + '"/>' + dots + sonEt +
      '<text x="' + pl + '" y="' + (H - 6) + '">' + fd(t0) + '</text><text x="' + (W - pr) + '" y="' + (H - 6) + '" text-anchor="end">' + fd(t1) + '</text></svg>';
  }

  /* Sporcu takibi (js/sportakip.js) aynı grafiği kompozisyon için kullanır */
  DA.chartSvg = chartSvg;
  DA.yuvarlakAdim = yuvarlakAdim;

  /* Danışan bilgisi doğrudan taşınabilen hesaplayıcılar; etikete göre ek öneri gelir */
  const KISAYOL = [
    ['Antropometri', ['bki', 'ideal', 'bel']],
    ['Enerji ve hedef', ['enerji', 'hedef', 'oruntu']],
    ['Plan', ['degisim', 'khsayim']]
  ];
  const ETIKET_ONERI = {
    diyabet: ['khsayim', 'gy', 'diyabetrisk'], gebe: ['gebelik', 'gebe'], emzik: ['gebelik', 'gebe'],
    sporcu: ['pal'], bobrek: ['sivi'], kvh: ['gy']
  };
  function kisayolHtml(c) {
    const byId = (id) => DA.calcs.find((x) => x.id === id);
    const link = (id) => { const k = byId(id); return k ?
      '<a class="chip" href="#/hesapla/' + id + '?c=' + esc(c.id) + '">' + esc(k.title.replace(/ \(.*\)/, '')) + '</a>' : ''; };
    const gosterilen = {};
    let h = KISAYOL.map((g) => '<div class="sect">' + esc(g[0]) + '</div><div class="chips wrap">' +
      g[1].map((id) => { gosterilen[id] = 1; return link(id); }).join('') + '</div>').join('');
    const oner = [];
    (c.tags || []).forEach((t) => (ETIKET_ONERI[t] || []).forEach((id) => {
      if (!gosterilen[id] && oner.indexOf(id) < 0) oner.push(id); }));
    if (oner.length) h += '<div class="sect">Klinik durumuna göre</div><div class="chips wrap">' + oner.map(link).join('') + '</div>';
    return '<details class="acc"><summary>Bu danışan için hesapla</summary><div class="body">' + h +
      '<p class="muted tiny" style="margin-bottom:0">Cinsiyet, yaş, boy, kilo, bel çevresi ve aktivite düzeyi otomatik dolar.</p></div></details>';
  }

  /* Klinik etiket ve alerji rozetleri */
  function rozetler(c) {
    const t = (c.tags || []).map((k) => { const e = (DA.clientTags || []).find((x) => x[0] === k); return e ? e[1] : k; });
    if (!t.length && !c.avoid) return '';
    return '<div class="row gap mt-s" style="flex-wrap:wrap">' +
      t.map((x) => '<span class="badge info">' + esc(x) + '</span>').join('') +
      (c.avoid ? '<span class="badge warn">Kaçınılan: ' + esc(c.avoid) + '</span>' : '') + '</div>';
  }

  /* Takip aralığı seçenekleri: bu süre geçtiyse danışan "geri dönmeli" sayılır. */
  const ARALIK = [[7, 'Haftalık'], [14, '2 haftada bir'], [21, '3 haftada bir'], [30, 'Ayda bir'], [60, '2 ayda bir'], [0, 'Hatırlatma yok']];

  /* Son ölçümden bu yana geçen gün. Ölçüm yoksa null. */
  function gecenGun(c) {
    const m = sortedMeas(c), son = m[m.length - 1];
    if (!son) return null;
    const t = new Date(son.d + 'T00:00');
    if (isNaN(t)) return null;
    return Math.floor((Date.now() - t.getTime()) / 86400000);
  }
  /* Takip aralığını aşmış danışanlar, en gecikmişten başlayarak.
     Ana sayfa bunu kullanıyor; hiç ölçümü olmayanlar da listeye girer. */
  DA.takipGereken = () => clients().map((c) => {
    const ar = c.aralik == null ? 21 : c.aralik;
    if (!ar) return null;                       /* hatırlatma kapalı */
    const g = gecenGun(c);
    if (g == null) return { c, gun: null, gecikme: 1 };   /* hiç ölçüm yok */
    return g >= ar ? { c, gun: g, gecikme: g - ar } : null;
  }).filter(Boolean).sort((a, b) => b.gecikme - a.gecikme);
  DA.gecenGun = gecenGun;
  /* Bir sonraki takip günü: son ölçüm + takip aralığı (YYYY-AA-GG). Ölçümü
     olmayan ya da hatırlatması kapalı danışan için null. Yerel bildirim
     (js/yerel.js) bu günü planlar; ana sayfadaki liste takipGereken'den. */
  DA.takipTarihi = (c) => {
    const ar = c.aralik == null ? 21 : c.aralik;
    if (!ar) return null;
    const m = sortedMeas(c), son = m[m.length - 1];
    if (!son || !/^\d{4}-\d{2}-\d{2}$/.test(son.d)) return null;
    const p = son.d.split('-').map(Number), t = new Date(p[0], p[1] - 1, p[2] + ar);
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  };

  /* Son N günde (varsayılan 7) kaydedilmiş ölçüm sayısı. Ana sayfa envanter
     yerine iş temposunu göstersin diye eklendi: "kaç danışanım var" her gün
     aynı, "bu hafta kaç ölçüm girdim" ise çalışmayı yansıtır.
     Gün sınırı takvim gününe göre: bugün dahil son N gün. */
  DA.sonGunOlcum = (gun) => {
    const n = gun == null ? 7 : gun;
    const sinir = new Date(); sinir.setHours(0, 0, 0, 0);
    sinir.setDate(sinir.getDate() - (n - 1));
    let say = 0;
    clients().forEach((c) => (c.meas || []).forEach((x) => {
      if (!x || !x.d) return;
      const t = new Date(x.d + 'T00:00');
      if (!isNaN(t) && t >= sinir) say++;
    }));
    return say;
  };

  /* Yetişkin BKİ sınıfı — hesaplayıcıdaki eşiklerle aynı (WHO). */
  function bkiSinif(b) {
    if (b < 16) return ['Ciddi zayıflık', 'bad'];
    if (b < 18.5) return ['Zayıf', 'warn'];
    if (b < 25) return ['Normal', 'ok'];
    if (b < 30) return ['Fazla kilolu', 'warn'];
    if (b < 35) return ['Obez (evre I)', 'bad'];
    if (b < 40) return ['Obez (evre II)', 'bad'];
    return ['Obez (evre III)', 'bad'];
  }

  /* İstatistik şeridi: boş kutu göstermek yerine dolu olanları gösterir. */
  function istatistik(c, m, last, first, bmi) {
    /* [etiket, değer, birim, alt not] — birim ayrı tutulur ki sayının yanında
       küçük ve soluk yazılabilsin; eskiden "kilo (kg)" gibi etikete gömülüydü. */
    const k = [];
    if (last.w) k.push(['kilo', fmt(last.w, 1), 'kg', '']);
    if (bmi) {
      const sn = age(c) != null && age(c) < 18 ? null : bkiSinif(bmi);
      k.push(['BKİ', fmt(bmi, 1), 'kg/m²', sn ? sn[0] : 'yaşa göre persentile bak']);
    }
    if (first && last && first !== last && first.w && last.w) {
      const d = last.w - first.w;
      /* "ilk ölçüme göre": "ilk ölçümden beri" dörtlü şeritte üç satıra kırılıyor,
         kutular boyca ayrışıyordu */
      k.push(['değişim', (d > 0 ? '+' : '') + fmt(d, 1), 'kg', 'ilk ölçüme göre']);
    }
    if (c.hedef > 0 && last.w) {
      /* "Değişim" ile aynı işaret düzeni: kilonun ne kadar değişmesi gerektiği.
         Eksi = verilecek, artı = alınacak. Aynı fmt kullanıldığı için eksi
         karakteri de iki kutuda aynı olur. */
      const gerek = c.hedef - last.w;
      k.push(['hedefe', Math.abs(gerek) < 0.05 ? '0' : (gerek > 0 ? '+' : '') + fmt(gerek, 1), 'kg',
        Math.abs(gerek) < 0.5 ? 'hedefte' : 'hedef ' + fmt(c.hedef, 1) + ' kg']);
    }
    if (last.fat) k.push(['yağ oranı', fmt(last.fat, 1), '%', '']);
    if (!k.length) return '';
    return '<div class="macros mt">' + k.map((x) =>
      '<div><b>' + esc(x[1]) + (x[2] ? '<i class="vu">' + esc(x[2]) + '</i>' : '') + '</b>' +
      '<small>' + esc(x[0]) + '</small>' +
      (x[3] ? '<small class="alt">' + esc(x[3]) + '</small>' : '') + '</div>').join('') + '</div>';
  }

  /* Yazdırma çıktısında kart çerçevesi istenmez. Eskiden tüm <div class="card">
     ve sondaki </div> kör bir regex'le siliniyordu; pediatric() kart yerine
     yükleme iskeleti döndürdüğünde bu etiketleri bozuyordu. Artık yalnızca
     baştaki kart sarmalayıcısı, o da varsa, soyulur. */
  function pediatrikYazdir(c, m) {
    const h = pediatric(c, m);
    return /^<div class="card"/.test(h)
      ? h.replace(/^<div class="card"[^>]*>/, '').replace(/<\/div>\s*$/, '')
      : h;
  }

  /* Grafik altındaki hedef özeti: ne kadar yol alındı, ne kadar kaldı. */
  function hedefOzet(c, last) {
    if (!(c.hedef > 0) || !last || !last.w) return '';
    const m = sortedMeas(c).filter((x) => x.w);
    if (m.length < 2) return '';
    const bas = m[0].w, simdi = last.w, hedef = c.hedef;
    const toplam = bas - hedef, alinan = bas - simdi;
    if (Math.abs(toplam) < 0.1) return '';
    const yuzde = Math.max(0, Math.min(100, alinan / toplam * 100));
    return '<div class="bar" style="margin-top:10px"><i style="width:' + Math.round(yuzde) + '%"></i></div>' +
      '<p class="muted tiny" style="margin:6px 0 0">Başlangıç ' + fmt(bas, 1) + ' → şimdi ' + fmt(simdi, 1) +
      ' → hedef ' + fmt(hedef, 1) + ' kg · yolun %' + fmt(yuzde, 0) + '’i alındı.</p>';
  }

  DA.views.danisan = (parts) => {
    const id = parts[0];
    if (!id) {
      const q = DA.trLower(DA.state().ui.clientQ || '');
      const list = clients().filter((c) => !q || DA.trLower(c.name).includes(q)).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
      return {
        title: 'Danışanlar', tab: 'danisan',
        html: '<div class="note">Veriler yalnızca bu cihazda saklanır. Sağlık verisi hassas kişisel veridir (KVKK); gerçek danışanlar için ad yerine kod/baş harf kullanmanı öneririm.</div>' +
          (clients().length > 4 ? '<input type="search" placeholder="Danışan ara…" value="' + esc(DA.state().ui.clientQ || '') + '" data-live="clientSearch" class="mb">' : '') +
          (list.length ? '<div class="list">' + list.map((c) => {
            const m = sortedMeas(c), last = m[m.length - 1], first = m[0];
            const d = last && first && m.length > 1 && last.w && first.w ? last.w - first.w : null;
            return '<a class="li chev" href="#/danisan/' + c.id + '"><span class="ic">' + esc((c.name[0] || '?').toUpperCase()) + '</span><span class="grow"><div class="t">' + esc(c.name) + '</div><div class="s">' + (last && last.w ? fmt(last.w, 1) + ' kg' : 'Ölçüm yok') + (d != null ? ' · ' + (d > 0 ? '+' : '') + fmt(d, 1) + ' kg' : '') + '</div></span></a>';
          }).join('') + '</div>' : DA.emptyState('users', { baslik: 'Henüz danışan yok',
            aciklama: 'Ölçüm geçmişi, kilo grafiği, hedef takibi ve danışan raporu burada tutulur.',
            eylem: { act: 'clientNew', etiket: 'İlk danışanı ekle', ico: 'plus' } })) +
          '<button class="fab" data-act="clientNew" aria-label="Danışan ekle">' + DA.icon('plus') + '</button>'
      };
    }
    const c = clients().find((x) => x.id === id);
    if (!c) return { title: 'Danışan', back: 'danisan', html: DA.bulunamadi('Danışan bulunamadı', '#/danisan', 'Danışanlara dön', 'users') };
    const m = sortedMeas(c), last = m[m.length - 1], first = m[0];
    const bmi = last && last.w && c.h ? last.w / Math.pow(c.h / 100, 2) : null;
    /* Tarihsiz ölçüm grafikte NaN üretip çizgiyi bozuyordu: yalnız tarihli noktalar */
    const wPts = m.filter((x) => x.w && /^\d{4}-\d{2}-\d{2}$/.test(x.d || '')).map((x) => ({ t: new Date(x.d + 'T00:00').getTime(), y: x.w }));
    const a = age(c);
    return {
      title: c.name, tab: 'danisan', back: 'danisan', yerlesince: bolumIsaretle,
      html: '<div class="card"><div class="row between"><div><b style="font-size:var(--t-lg)">' + esc(c.name) + '</b><div class="muted small">' + (c.sex === 'K' ? 'Kadın' : 'Erkek') + (a ? ' · ' + a + ' yaş' : '') + (c.h ? ' · ' + fmt(c.h, 0) + ' cm' : '') + '</div></div><button class="btn ghost sm" data-act="clientEdit" data-id="' + c.id + '">Düzenle</button></div>' +
        (last ? istatistik(c, m, last, first, bmi) : '') +
        rozetler(c) + '</div>' +
        '<div class="grid2 mb"><a class="btn sec block" href="#/hesapla/enerji?c=' + c.id + '">Enerji hesapla</a><button class="btn block" data-act="measNew" data-id="' + c.id + '">' + DA.icon('plus') + ' Ölçüm ekle</button></div>' +
        bolumGezinti() +
        kisayolHtml(c) +
        pediatric(c, m) +
        '<div class="card"><h2>Kilo grafiği</h2>' + chartSvg(wPts, 'kg', c.hedef) + hedefOzet(c, last) +
          (wPts.length >= 2 ? '<a class="btn ghost block mt-s" href="#/ilerleme/' + c.id + '">' + DA.icon('share') + ' İlerleme kartı (görsel)</a>' : '') + '</div>' +
        (DA.sporTakip ? DA.sporTakip.kart(c) : '') +
        '<div class="sect" id="dOlcum" data-bolum>Ölçümler</div>' +
        (m.length ? '<div class="list">' + m.slice().reverse().map((x) => '<button class="li" data-act="measEdit" data-id="' + c.id + '" data-mid="' + x.id + '"><span class="grow"><div class="t">' + esc(DA.fdate(x.d)) + '</div><div class="s">' + [x.w ? fmt(x.w, 1) + ' kg' : '', x.h ? fmt(x.h, 0) + ' cm' : '', x.waist ? 'bel ' + fmt(x.waist, 0) : '', x.hip ? 'kalça ' + fmt(x.hip, 0) : '', x.fat ? 'yağ %' + fmt(x.fat, 1) : '', x.kiv ? 'Σ kıvrım ' + fmt(x.kiv, 1) + ' mm' : ''].filter(Boolean).join(' · ') + (x.note ? ' — ' + esc(x.note) : '') + '</div></span></button>').join('') + '</div>' : DA.emptyState('scale', { baslik: 'Henüz ölçüm yok',
          aciklama: 'İlk ölçümü girdikten sonra kilo grafiği, değişim ve hedefe kalan otomatik çıkar.',
          eylem: { act: 'measNew', veri: 'data-id="' + c.id + '"', etiket: 'Ölçüm ekle', ico: 'plus' } })) +
        /* ADIME düzeni (js/dosya.js): değerlendirme → tanı → müdahale → izlem.
           Eskiden ölçümlerden sonra tek bir "Notlar" kutusu vardı. */
        (DA.dosya ? DA.dosya.degerlendirme(c) + DA.dosya.tani(c) + '<div class="sect" id="dPlan" data-bolum>Müdahale</div>' : '') +
        planHtml(c) +
        (DA.liste ? DA.liste.danisanKarti(c) : '') +
        (DA.dosya ? DA.dosya.mudahale(c) : '') +
        savedCalcs(c) +
        (DA.dosya ? DA.dosya.izlem(c)
          : '<div class="card"><h2>Notlar</h2><textarea data-live="clientNote" data-id="' + c.id + '" placeholder="Anamnez, hedefler, alerjiler, planlanan kontroller…">' + esc(c.note || '') + '</textarea></div>') +
        '<a class="btn block" href="#/yazdir/danisan/' + c.id + '">' + DA.icon('share') + ' Danışan raporu (PDF / Paylaş)</a>'
    };
  };
  /* Danışan sayfası uzun tek kaydırma: özet, grafik, ölçümler, ADIME dosyası,
     plan. Üstte yapışkan bölüm çipleri bölüme atlatır; kaydırdıkça bulunulan
     bölüm seçili görünür. Sekmeye bölmek yerine atlama: her şey yine tek
     sayfada, yazdırma ve arama bozulmaz. */
  const BOLUM = [['dOzet', 'Özet'], ['dOlcum', 'Ölçümler'], ['dDeger', 'Değerlendirme'], ['dTani', 'Tanı'], ['dPlan', 'Müdahale'], ['dIzlem', 'İzlem']];
  function bolumGezinti() {
    return '<nav class="bolum-gez chips" id="bolumGez" aria-label="Danışan bölümleri">' + BOLUM.map((b, i) =>
      '<button class="chip' + (i ? '' : ' on') + '" data-act="bolumeGit" data-hedef="' + b[0] + '"' + (i ? '' : ' aria-current="true"') + '>' + b[1] + '</button>').join('') + '</nav>';
  }
  DA.actions.bolumeGit = (el) => {
    const h = el.dataset.hedef === 'dOzet' ? null : document.getElementById(el.dataset.hedef);
    const yumusak = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (h) h.scrollIntoView({ block: 'start', behavior: yumusak ? 'smooth' : 'auto' }); else window.scrollTo({ top: 0, behavior: yumusak ? 'smooth' : 'auto' });
    /* Odak da bölüme taşınır: yalnız kaydırınca VoiceOver ve klavye çipte
       kalıyor, sonraki adım bölümün başından değil şeritten devam ediyordu.
       preventScroll: yumuşak kaydırmayı kesmesin. */
    const odak = h || DA.$('#app');
    if (odak) { if (h) h.setAttribute('tabindex', '-1'); try { odak.focus({ preventScroll: true }); } catch (e) { /* yok say */ } }
  };
  function bolumIsaretle() {
    const nav = document.getElementById('bolumGez');
    if (!nav) return;
    /* Bölüm, atlanınca durduğu yere (kendi scroll-margin-top'u) geldiyse
       seçili. Eski sınır "çip şeridinin altı + 30 px" elle seçilmiş bir
       paydı; şerit yüksekliği yazı boyutuyla değişince atlanan bölüm seçili
       görünmeyebiliyordu, test de 12 ile 30 arasını ayıramıyordu. */
    let akt = 'dOzet';
    BOLUM.slice(1).forEach((b) => {
      const el = document.getElementById(b[0]);
      if (!el) return;
      const pay = parseFloat(getComputedStyle(el).scrollMarginTop) || nav.getBoundingClientRect().bottom;
      if (el.getBoundingClientRect().top <= pay + 2) akt = b[0];
    });
    /* Seçili çip renkle birlikte aria-current da taşır: ekran okuyucu
       yalnız sınıfı göremiyor, hangi bölümde olunduğunu söyleyemiyordu. */
    nav.querySelectorAll('.chip').forEach((c) => {
      const on = c.dataset.hedef === akt;
      c.classList.toggle('on', on);
      if (on) c.setAttribute('aria-current', 'true'); else c.removeAttribute('aria-current');
    });
  }
  window.addEventListener('scroll', bolumIsaretle, { passive: true });
  DA.bolumIsaretle = bolumIsaretle;

  /* Danışana kaydedilmiş değişim listesi planı */
  function planHtml(c) {
    if (!c.plan) return '<div class="card">' + DA.emptyState('swap', { baslik: 'Henüz plan yok',
      aciklama: 'Değişim listesinde grup sayılarını belirle ve bu danışana kaydet; plan burada görünsün.',
      eylem: { href: '#/hesapla/degisim?c=' + esc(c.id), etiket: 'Plan oluştur', ico: 'swap' } }) + '</div>';
    const p = c.plan, top = DA.exchange ? DA.exchange.planToplam(p) : (p.top || {});
    return '<div class="card"><div class="row between"><div><b>Değişim listesi planı</b>' +
      '<div class="muted small">' + esc(DA.fdate(p.d)) + '</div></div>' +
      '<a class="btn ghost sm" href="#/hesapla/degisim?c=' + esc(c.id) + '">Düzenle</a></div>' +
      '<div class="macros mt"><div><b>' + fmt(top.kcal, 0) + '<i class="vu">kcal</i></b><small>enerji</small></div>' +
      '<div><b>' + fmt(top.c, 0) + DA.birim('g') + '</b><small>karbonhidrat</small></div>' +
      '<div><b>' + fmt(top.p, 0) + DA.birim('g') + '</b><small>protein</small></div>' +
      '<div><b>' + fmt(top.f, 0) + DA.birim('g') + '</b><small>yağ</small></div></div></div>';
  }

  /* Danışan dosyasına işlenmiş hesaplar */
  function savedCalcs(c) {
    const list = (c.calcs || []).slice();
    if (!list.length) return '';
    /* Aynı hesabın farklı tarihleri tek grupta, eskiden yeniye, farkıyla birlikte */
    const grup = [];
    DA.tarihSirali(list).forEach((x) => {
      let g = grup.find((y) => y.t === x.t);
      if (!g) { g = { t: x.t, ico: x.ico, k: x.k, u: x.u, kayit: [] }; grup.push(g); }
      g.kayit.push(x);
    });
    return '<div class="sect">Kayıtlı hesaplar</div>' + grup.map((g) => {
      const say = g.kayit.filter((x) => x.v != null);
      const ilk = say[0], son = say[say.length - 1];
      const fark = (say.length > 1 && ilk !== son) ? son.v - ilk.v : null;
      return '<div class="card"><div class="row between">' +
        '<div><b>' + esc(g.t) + '</b>' + (g.k ? '<div class="muted small">' + esc(g.k) + '</div>' : '') + '</div>' +
        (fark != null ? '<span class="badge ' + (Math.abs(fark) < 0.05 ? '' : fark > 0 ? 'warn' : 'ok') + '">' +
          (fark > 0 ? '+' : '−') + fmt(Math.abs(fark), 2) + (g.u ? ' ' + esc(g.u) : '') + '</span>' : '') + '</div>' +
        '<div class="list mt-s">' + g.kayit.slice().reverse().map((x, i, arr) => {
          const onc = arr[i + 1];
          const d = (x.v != null && onc && onc.v != null) ? x.v - onc.v : null;
          return '<div class="li"><span class="grow"><div class="t">' + esc(DA.fdate(x.d)) + '</div>' +
            '<div class="s">' + esc(x.s) + '</div></span>' +
            (d != null ? '<span class="end' + (Math.abs(d) < 0.05 ? '' : d > 0 ? ' up' : ' down') + '">' +
              (d > 0 ? '+' : d < 0 ? '−' : '') + fmt(Math.abs(d), 2) + '</span>' : '') +
            /* Sil düğmesi 44 px: 36 px'lik hedef parmakla iskaya açıktı (iOS kılavuzu, WCAG 2.2) */
            '<button class="iconbtn" data-act="calcDelete" data-id="' + c.id +
            '" data-cid="' + x.id + '" aria-label="Sil">' + DA.icon('trash') + '</button></div>';
        }).join('') + '</div></div>';
    }).join('');
  }
  DA.actions.calcDelete = (el) => {
    const c = clients().find((x) => x.id === el.dataset.id);
    c.calcs = (c.calcs || []).filter((x) => x.id !== el.dataset.cid);
    DA.save(); DA.render(true);
  };
  /* Hesaplayıcılardan çağrılır */
  DA.saveCalcToClient = (clientId, rec) => {
    const c = clients().find((x) => x.id === clientId);
    if (!c) return DA.toast('Danışan bulunamadı');
    c.calcs = c.calcs || [];
    c.calcs.push({ id: uid(), d: DA.today(), t: rec.t, s: rec.s, ico: rec.ico, k: rec.k, v: rec.v, u: rec.u });
    DA.save();
    DA.toast(c.name + ' dosyasına kaydedildi');
  };

  /* Ana sayfadan hızlı ölçüm: danışan seç, ölçüm formunu aç */
  DA.actions.quickMeas = () => {
    const list = clients();
    if (!list.length) return DA.toast('Önce danışan ekle');
    if (list.length === 1) return DA.actions.measNew({ dataset: { id: list[0].id } });
    DA.sheet('Kime ölçüm ekleniyor?', '<div class="list">' + list.map((c) =>
      '<button class="li chev" data-act="measNew" data-id="' + c.id + '"><span class="ic">' + esc((c.name[0] || '?').toUpperCase()) + '</span>' +
      '<span class="grow"><div class="t">' + esc(c.name) + '</div></span></button>').join('') + '</div>');
  };

  DA.live.clientSearch = (el) => { DA.state().ui.clientQ = el.value; DA.save(); DA.render(true); const i = DA.$('input[data-live=clientSearch]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } };
  DA.live.clientNote = (el) => { const c = clients().find((x) => x.id === el.dataset.id); c.note = el.value; DA.save(); };

  /* Klinik durum etiketleri — ilgili araçları öne çıkarmak ve raporda görünmek için */
  const ETIKET = [['diyabet', 'Diyabet'], ['gebe', 'Gebelik'], ['emzik', 'Emzirme'], ['bobrek', 'Böbrek'],
    ['kvh', 'Kalp-damar'], ['colyak', 'Çölyak'], ['tiroid', 'Tiroid'], ['sporcu', 'Sporcu']];
  DA.clientTags = ETIKET;
  const PALS = [['', 'Belirtilmedi'], ['1.4', 'Az aktif (1,4)'], ['1.5', 'Az aktif — masa başı (1,5)'],
    ['1.7', 'Orta aktif (1,6–1,79)'], ['1.9', 'Aktif (1,8–1,99)'], ['2.1', 'Çok aktif (≥2,0)']];

  function clientForm(c) {
    c = c || {};
    return '<form data-form="client" data-id="' + (c.id || '') + '"><label class="fld"><span>Ad / kod</span><input type="text" name="name" required value="' + esc(c.name || '') + '"></label>' +
      '<div class="fld"><span>Cinsiyet</span><div class="seg"><label><input type="radio" name="sex" value="K"' + (c.sex === 'K' ? ' checked' : '') + '><span>Kadın</span></label><label><input type="radio" name="sex" value="E"' + (c.sex !== 'K' ? ' checked' : '') + '><span>Erkek</span></label></div></div>' +
      '<div class="grid2"><label class="fld"><span>Doğum tarihi</span><input type="date" name="bdate" value="' + esc(c.bdate || '') + '"></label><label class="fld"><span>Boy (cm)</span><input type="text" inputmode="decimal" name="h" value="' + esc(c.h || '') + '"></label></div>' +
      '<p class="muted tiny">Doğum tarihi girilirse 0–19 yaş için WHO büyüme persentili otomatik hesaplanır.</p>' +
      '<label class="fld"><span>Fiziksel aktivite düzeyi (PAL)</span><select name="pal">' +
      PALS.map((o) => '<option value="' + o[0] + '"' + (String(c.pal || '') === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') +
      '</select></label>' +
      '<div class="fld" role="group" aria-labelledby="klinikEt"><span id="klinikEt">Klinik durum</span><div class="chips" style="padding-bottom:2px">' +
      ETIKET.map((t) => '<label class="chip tag' + (((c.tags || []).indexOf(t[0]) >= 0) ? ' on' : '') + '">' +
        '<input type="checkbox" name="tag_' + t[0] + '"' + (((c.tags || []).indexOf(t[0]) >= 0) ? ' checked' : '') + '>' +
        esc(t[1]) + '</label>').join('') + '</div></div>' +
      '<label class="fld"><span>Alerji / sevmedikleri</span><input type="text" name="avoid" value="' + esc(c.avoid || '') +
      '" placeholder="örn. fındık, laktoz, kırmızı et"></label>' +
      '<div class="grid2"><label class="fld"><span>Hedef kilo (kg)</span><input type="text" inputmode="decimal" name="hedef" value="' +
      esc(c.hedef || '') + '" placeholder="isteğe bağlı"></label>' +
      '<label class="fld"><span>Takip aralığı</span><select name="aralik">' +
      ARALIK.map((o) => '<option value="' + o[0] + '"' + (String(c.aralik == null ? 21 : c.aralik) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') +
      '</select></label></div>' +
      '<p class="muted tiny">Takip aralığı: bu süre boyunca ölçüm girilmezse ana sayfada hatırlatılır.</p>' +
      '<button class="btn block">Kaydet</button>' + (c.id ? '<button type="button" class="btn danger block mt-s" data-act="clientDelete" data-id="' + c.id + '">Danışanı sil</button>' : '') + '</form>';
  }
  DA.actions.clientNew = () => DA.sheet('Yeni danışan', clientForm());
  DA.actions.clientEdit = (el) => DA.sheet('Danışanı düzenle', clientForm(clients().find((c) => c.id === el.dataset.id)));
  /* 0 = "Hatırlatma yok": `parseInt(..) || 21` sıfırı 21'e çeviriyordu,
     kapatılan danışan takip listesine ve kilit ekranı bildirimine giriyordu. */
  const aralikOku = (v) => { const a = parseInt(v, 10); return Number.isFinite(a) && a >= 0 ? a : 21; };
  DA.forms.client = (f) => {
    const d = DA.formData(f); if (!d.name.trim()) return;
    const S = DA.state();
    if (f.dataset.id) {
      const c = S.clients.find((x) => x.id === f.dataset.id);
      Object.assign(c, { name: d.name.trim(), sex: d.sex, bdate: d.bdate || null, birth: d.bdate ? parseInt(d.bdate.slice(0, 4), 10) : c.birth,
        h: num(d.h) || null, pal: d.pal || null, tags: ETIKET.filter((t) => d['tag_' + t[0]]).map((t) => t[0]), avoid: (d.avoid || '').trim(),
        hedef: num(d.hedef) || null, aralik: aralikOku(d.aralik) });
      DA.save(); DA.closeSheet(); DA.render(true);
    } else {
      const c = { id: uid(), name: d.name.trim(), sex: d.sex, bdate: d.bdate || null, birth: d.bdate ? parseInt(d.bdate.slice(0, 4), 10) : null,
        h: num(d.h) || null, pal: d.pal || null, tags: ETIKET.filter((t) => d['tag_' + t[0]]).map((t) => t[0]), avoid: (d.avoid || '').trim(),
        hedef: num(d.hedef) || null, aralik: aralikOku(d.aralik), note: '', meas: [] };
      S.clients.push(c); DA.save(); DA.closeSheet(); DA.go('danisan/' + c.id);
    }
  };
  DA.actions.clientDelete = (el) => {
    const S = DA.state(), i = S.clients.findIndex((c) => c.id === el.dataset.id);
    if (i < 0) return;
    const silinen = S.clients[i];
    S.clients.splice(i, 1); DA.save(); DA.closeSheet(); DA.go('danisan');
    DA.silGeriAl(esc(silinen.name) + ' silindi', () => { DA.state().clients.splice(i, 0, silinen); });
  };

  function measForm(cid, x) {
    x = x || {};
    return '<form data-form="meas" data-id="' + cid + '" data-mid="' + (x.id || '') + '"><label class="fld"><span>Tarih</span><input type="date" name="d" value="' + (x.d || DA.today()) + '" required></label>' +
      '<div class="grid2"><label class="fld"><span>Kilo (kg)</span><input type="text" inputmode="decimal" name="w" value="' + esc(x.w || '') + '"></label><label class="fld"><span>Yağ %</span><input type="text" inputmode="decimal" name="fat" value="' + esc(x.fat || '') + '"></label>' +
      '<label class="fld"><span>Bel (cm)</span><input type="text" inputmode="decimal" name="waist" value="' + esc(x.waist || '') + '"></label><label class="fld"><span>Kalça (cm)</span><input type="text" inputmode="decimal" name="hip" value="' + esc(x.hip || '') + '"></label>' +
      '<label class="fld"><span>Boy (cm)</span><input type="text" inputmode="decimal" name="h" value="' + esc(x.h || '') + '" placeholder="çocukta her ölçümde"></label>' +
      '<label class="fld"><span>Σ deri kıvrımı (mm)</span><input type="text" inputmode="decimal" name="kiv" value="' + esc(x.kiv || '') + '" placeholder="sporcu izlemi"></label></div>' +
      '<label class="fld"><span>Not</span><input type="text" name="note" value="' + esc(x.note || '') + '"></label><button class="btn block">Kaydet</button>' +
      (x.id ? '<button type="button" class="btn danger block mt-s" data-act="measDelete" data-id="' + cid + '" data-mid="' + x.id + '">Ölçümü sil</button>' : '') + '</form>';
  }
  DA.actions.measNew = (el) => DA.sheet('Ölçüm ekle', measForm(el.dataset.id));
  DA.actions.measEdit = (el) => { const c = clients().find((x) => x.id === el.dataset.id); DA.sheet('Ölçümü düzenle', measForm(c.id, c.meas.find((m) => m.id === el.dataset.mid))); };
  DA.forms.meas = (f) => {
    const d = DA.formData(f), c = clients().find((x) => x.id === f.dataset.id);
    const rec = { d: d.d, w: num(d.w) || null, fat: num(d.fat) || null, waist: num(d.waist) || null, hip: num(d.hip) || null, h: num(d.h) || null,
      kiv: num(d.kiv) || null, note: d.note.trim() };
    if (!rec.w && !rec.fat && !rec.waist && !rec.hip && !rec.h && !rec.kiv) return DA.toast('En az bir ölçüm değeri gir');
    if (f.dataset.mid) Object.assign(c.meas.find((m) => m.id === f.dataset.mid), rec); else c.meas.push(Object.assign({ id: uid() }, rec));
    DA.save(); DA.closeSheet(); DA.render(true);
  };
  /* ---- Danışan raporu ---- */
  DA.views._printClient = (parts) => {
    const c = clients().find((x) => x.id === parts[0]);
    if (!c) return { title: 'Rapor', back: 'danisan', html: DA.bulunamadi('Danışan bulunamadı', '#/danisan', 'Danışanlara dön', 'users') };
    const m = sortedMeas(c), last = m[m.length - 1], first = m[0];
    /* Tarihsiz ölçüm grafikte NaN üretip çizgiyi bozuyordu: yalnız tarihli noktalar */
    const wPts = m.filter((x) => x.w && /^\d{4}-\d{2}-\d{2}$/.test(x.d || '')).map((x) => ({ t: new Date(x.d + 'T00:00').getTime(), y: x.w }));
    const a2 = age(c);
    const bmiOf = (x) => { const h = x.h || c.h; return (x.w && h) ? x.w / Math.pow(h / 100, 2) : null; };
    const bmiPts = m.map((x) => ({ t: new Date(x.d + 'T00:00').getTime(), y: bmiOf(x) })).filter((x) => x.y);
    const rows = m.slice().reverse().map((x) => {
      const b2 = bmiOf(x);
      return '<tr><td>' + esc(DA.fdate(x.d)) + '</td><td class="n">' + (x.w ? fmt(x.w, 1) : '—') + '</td>' +
        '<td class="n">' + (x.h || c.h ? fmt(x.h || c.h, 0) : '—') + '</td>' +
        '<td class="n">' + (b2 ? fmt(b2, 1) : '—') + '</td>' +
        '<td class="n">' + (x.waist ? fmt(x.waist, 0) : '—') + '</td>' +
        '<td class="n">' + (x.fat ? fmt(x.fat, 1) : '—') + '</td></tr>';
    }).join('');
    const delta = (first && last && first !== last && first.w && last.w) ? last.w - first.w : null;
    /* Bölümler açılıp kapatılır (DA.cikti, js/core.js). Ayar kartında
       yalnız bu raporda içeriği olan bölümler görünür. */
    const g = (k) => DA.cikti.acik('danisan', k);
    const pediatrik = pediatrikYazdir(c, m);
    const planVar = !!(c.plan && c.plan.ex && Object.keys(c.plan.ex).some((k) => c.plan.ex[k] > 0));
    const bolumler = [['klinik', 'Klinik durum', (c.tags || []).length || c.avoid], ['olcum', 'Ölçümler', m.length],
      ['grafik', 'Grafikler', wPts.length > 1 || bmiPts.length > 1], ['buyume', 'Büyüme persentili', pediatrik],
      ['plan', 'Değişim planı', planVar], ['makro', 'Enerji ve makrolar', planVar && g('plan')],
      ['hesap', 'Kayıtlı hesaplar', (c.calcs || []).length]].filter((b) => b[2]).map((b) => [b[0], b[1]])
      .concat(DA.dosya ? DA.dosya.bolumler(c) : [], c.note ? [['not', 'Genel not']] : []);
    return {
      title: 'Danışan raporu', tab: 'danisan', back: 'danisan/' + c.id, noRecent: true,
      html: '<div class="noprint grid2 mb"><button class="btn block" data-act="doPrint">PDF olarak kaydet / yazdır</button>' +
        '<button class="btn ghost block" data-act="clientShare" data-id="' + c.id + '">Metin olarak paylaş</button></div>' +
        DA.cikti.panel('danisan', bolumler) +
        '<div class="printdoc">' + DA.antet() + '<h2>' + esc(c.name) + '</h2>' +
        '<div class="alt">' + (c.sex === 'K' ? 'Kadın' : 'Erkek') + (a2 != null ? ' · ' + a2 + ' yaş' : '') +
        (c.h ? ' · ' + fmt(c.h, 0) + ' cm' : '') + ' · Rapor tarihi ' + esc(DA.fdate(DA.today())) + '</div>' +
        (((c.tags || []).length || c.avoid) && g('klinik') ? '<div class="sat blok">' +
          ((c.tags || []).length ? '<b>Klinik durum:</b> ' + esc((c.tags || []).map((k) => {
            const e = (DA.clientTags || []).find((x) => x[0] === k); return e ? e[1] : k; }).join(', ')) : '') +
          (c.avoid ? (((c.tags || []).length ? ' · ' : '') + '<b>Kaçınılan:</b> ' + esc(c.avoid)) : '') + '</div>' : '') +
        (!m.length ? '<p>Henüz ölçüm kaydı yok.</p>' : !g('olcum') ? '' : '<table><thead><tr><th>Tarih</th><th class="n">Kilo</th><th class="n">Boy</th><th class="n">BKİ</th><th class="n">Bel</th><th class="n">Yağ %</th></tr></thead><tbody>' + rows + '</tbody></table>') +
        (delta != null && g('olcum') ? '<div><b>Toplam değişim:</b> ' + (delta > 0 ? '+' : '−') + fmt(Math.abs(delta), 1) + ' kg (' + m.length + ' ölçüm)</div>' : '') +
        (wPts.length > 1 && g('grafik') ? '<div class="blok"><h3>Kilo seyri</h3>' + chartSvg(wPts, 'kg') + '</div>' : '') +
        (bmiPts.length > 1 && g('grafik') ? '<div class="blok"><h3>BKİ seyri</h3>' + chartSvg(bmiPts, 'kg/m²') + '</div>' : '') +
        (g('buyume') ? pediatrik : '') +
        (DA.exchangePlanHtml && g('plan') ? DA.exchangePlanHtml(c.plan, { makro: g('makro') }) : '') +
        ((c.calcs || []).length && g('hesap') ? '<div class="blok"><h3>Kayıtlı hesaplar</h3>' +
          (c.calcs || []).slice().reverse().map((x) => '<div class="sat">' + esc(DA.fdate(x.d)) + ' — ' + esc(x.t) + ': ' + esc(x.s) + '</div>').join('') + '</div>' : '') +
        (DA.dosya ? DA.dosya.rapor(c, g) : '') +
        (c.note && g('not') ? '<div class="blok"><h3>Notlar</h3>' + esc(c.note).replace(/\n/g, '<br>') + '</div>' : '') +
        DA.dipnot('bu rapor bireysel tıbbi tavsiye yerine geçmez.') + '</div>'
    };
  };
  DA.actions.clientShare = (el) => {
    const c = clients().find((x) => x.id === el.dataset.id), m = sortedMeas(c), g = (k) => DA.cikti.acik('danisan', k);
    const t = c.name + '\n' + (c.sex === 'K' ? 'Kadın' : 'Erkek') + (age(c) != null ? ' · ' + age(c) + ' yaş' : '') + '\n\n' +
      (g('olcum') ? m : []).slice().reverse().map((x) => DA.fdate(x.d) + ': ' + [x.w ? fmt(x.w, 1) + ' kg' : '', x.h ? fmt(x.h, 0) + ' cm' : '', x.waist ? 'bel ' + fmt(x.waist, 0) : ''].filter(Boolean).join(' · ')).join('\n') +
      (c.note && g('not') ? '\n\nNot: ' + c.note : '') + '\n\n' + DA.dyt();
    DA.shareText(c.name + ' — rapor', t);
  };

  DA.actions.measDelete = (el) => {
    const c = clients().find((x) => x.id === el.dataset.id);
    const i = c.meas.findIndex((m) => m.id === el.dataset.mid);
    if (i < 0) return;
    const silinen = c.meas[i];
    c.meas.splice(i, 1); DA.save(); DA.closeSheet(); DA.render(true);
    DA.silGeriAl(DA.fdate(silinen.d) + ' ölçümü silindi', () => { c.meas.splice(i, 0, silinen); });
  };
})();
