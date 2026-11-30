# iOS kabuğu (Capacitor)

Web uygulaması derlemesiz kalır. Bu klasörde yalnızca App Store paketi için
Capacitor projesi var. Uygulamanın kendisi `../js`, `../css` ve
`../index.html`.

## Neden

- App Store, bir web sitesini paketlemekten öteye geçmeyen uygulamayı
  reddediyor (Guideline 4.2). Kabukta şunlar çalışır:
  - titreşim (Haptics)
  - takip günü bildirimi (Local Notifications)
  - sistem paylaşım sayfası (Share)
- WKWebView'de iki web yöntemi çalışmıyor:
  - `window.print()` hiçbir şey yapmıyor.
  - `<a download>` dosya indirmiyor.
- PDF ve yedek bu yüzden eklentiyle yapılıyor:
  - PDF için Printer eklentisi kullanılır.
  - Yedek için Filesystem ve Share birlikte kullanılır.
- Köprü kodu `../js/yerel.js`. Tarayıcıda (PWA) hiçbir şeyi değiştirmez.

## Kurulum (Mac, güncel Xcode)

Bu adımlar sırayla uygulanır:

```sh
cd kabuk
npm install
npm run hazirla              # web dosyalarını www/ klasörüne kopyalar
npx cap add ios              # ios/ Xcode projesini oluşturur (yalnız ilk kez)
npm run hazirla              # ios/ artık var: simge ve açılış görseli yerleşir
npx cap sync ios
npx cap open ios
```

Web dosyalarında her değişiklikten sonra `npm run ios` yeterli. Bu komut
kopyalar, eşitler ve Xcode'u açar.

> **Yayından sonra adresi değiştirme.** `capacitor.config.json` içine
> `server.iosScheme` ya da `server.hostname` eklenir/değişirse WKWebView
> uygulamayı başka bir "origin"de açar. IndexedDB ve localStorage origin'e
> bağlıdır: bütün danışan verisi eski adreste yetim kalır, uygulama boş açılır.

## Xcode'da

1. **Bundle Identifier:** `capacitor.config.json` içindeki
   `com.ornek.diyetasistani` yer tutucudur. Apple Developer hesabındaki
   kimlikle değiştir. Sonra `npx cap sync ios` çalıştır.
2. **Signing & Capabilities:** takımını seç.
   - Push Notifications yetkisi GEREKMEZ, çünkü bildirimler yereldir.
3. **Uygulama simgesi ve açılış görseli:** `npm run hazirla` bunları
   kendisi yerleştirir (`ios/` varsa). Kaynaklar:
   - `../icons/icon-1024.png`: köşesiz, saydamsız (App Store şartı). iOS
     köşeyi kendisi yuvarlar.
   - `../icons/acilis-2732.png`: koyu zemin, ortada simge. Capacitor
     şablonunun kendi logolu açılışının yerine geçer.
   Simgeler `python3 ../tools/simge_uret.py` ile üretilir (Pillow gerekir).
   Xcode AppIcon'da birden çok boy isterse "Single Size" seç.
4. **Info.plist:** ek izin anahtarı gerekmiyor.
   - Bildirim izni ilk kullanımda sistem tarafından sorulur. Uygulama bunu
     Ayarlar'da "Takip hatırlatması" açılınca ister.
   - `NSUserTrackingUsageDescription` EKLEME (aşağıya bak).

## App Store Connect

- **App Privacy:** "Data Not Collected".
  - Veri cihazdan çıkmıyor.
  - Sunucu, hesap, analitik ve reklam yok.
- **Gizlilik politikası URL'si (5.1.1, zorunlu):**
  `https://catameniaa.github.io/diyet-asistani/gizlilik.html`. Aynı sayfa
  uygulamada Ayarlar → Hakkında'dan açılır (`../gizlilik.html`). Davranış
  değişirse sayfa da değişmeli; testler sayfadaki birkaç sözü ve "Tüm
  verileri sil"in kopyaları da sildiğini denetliyor.
- **Mağaza sürümünde olmayanlar (1.4.2, ilaç dozu hesaplayıcıları):**
  KH sayımı (İ:KH, düzeltme faktörü, öğün bolusu) ve GIR. `js/yerel.js`
  kabukta bunları çıkarır; web sürümünde duruyorlar. Takviye bilgileri
  (sporcu, yeniden besleme) kullanıcı kararıyla duruyor.
- **App Tracking Transparency yok, bilerek:**
  - Uygulama izleme yapmıyor.
  - Apple, izleme yapmayan uygulamanın gizlilik bilgisinde izleme beyan
    etmemesini söylüyor.
  - ATT izni istemek "izleme yapıyoruz" beyanıyla birlikte gelir. Gizlilik
    etiketinde izleme işaretli kalırsa inceleme ATT istemi bekler.
- **Review Notes (öneri):**
  - Uygulama çevrimdışı çalışır.
  - Bütün veriler cihazdadır.
  - Takip hatırlatması Ayarlar → Uygulama bölümünden açılır.
  - PDF, menü ya da analiz ekranındaki "PDF / Paylaş" düğmesiyle alınır.
  - Yedek, Ayarlar → Yedek bölümünden alınır.

## Cihazda doğrulanacaklar

Bu ortamda npm ve Xcode yok, bu yüzden kabuk derlenmedi. Köprü sahte eklentilerle test edildi (`node tools/test/run.js`, "Yerel:" satırları). Gerçek iPhone'da şunlara bak:

- [ ] "PDF olarak kaydet / yazdır": iOS yazdırma sayfası açılıyor mu? Yalnız
      çıktı belgesi mi basılıyor (print CSS uygulanıyor mu)?
      `@capgo/capacitor-printer` `printWebView` kullanılıyor.
- [ ] Yedek al ve Numbers şablonu paylaşım sayfasını açıyor mu? "Dosyalara
      Kaydet" çalışıyor mu?
- [ ] Takip hatırlatması açılınca izin soruluyor mu? Bildirim ertesi
      takip gününde geliyor mu? Bildirimde ad yok, yalnız sayı var mı?
- [ ] Durum çubuğu yazısı koyu temada açık, açık temada koyu mu?
- [ ] Çentik ve ana ekran çubuğu çevresinde içerik kesilmiyor mu? Yan
      çevirince de kesilmemeli.
- [ ] Sayfa kenarda esnemiyor mu? Uzun basınca metin seçimi çıkmıyor mu?
- [ ] Yedek ya da PDF paylaşıldıktan sonra uygulamanın önbelleğinde
      (Library/Caches/paylasim) dosya kalmıyor mu?
- [ ] Uygulama kilidi kuruluyken takip bildirimleri yerinde kalıyor mu
      (kilitliyken açıp kapatınca silinmemeli)? Kilit açılınca yenileniyor mu?
- [ ] Yazdırma sayfası iptal edilince hata uyarısı çıkmıyor mu? (Eklentinin
      iptal mesajı doğrulanmadı; kod `cancel` sözcüğünü arıyor.)
- [ ] Kurtarma kodu "Kopyala" ile panoya geçiyor mu? (`navigator.clipboard`
      kabukta doğrulanmadı; olmazsa koda dokununca tamamı seçilir.)
- [ ] Ana ekranda yeni simge (kâse + fide) görünüyor mu? Açılışta Capacitor
      logosu değil, koyu zeminde simge mi çıkıyor?
