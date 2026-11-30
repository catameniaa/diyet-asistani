"""Diyet Asistanı simgeleri ve işareti: kâse + fide, turuncu degrade zemin.

Neden: eski simge (beyaz elma silueti) düşük çözünürlükten büyütülmüş gibi
duruyordu, App Store'un istediği 1024 px sürüm de yoktu. İşaret yazdırma
antetinde SVG olarak da kullanılıyor (DA.isaret, js/core.js). İki çizimin
aynı kalması için geometri burada bir kez tanımlanır: PNG'ler PIL ile,
icons/isaret.svg aynı sayılardan yazılır; test, core.js'teki yolların bu
dosyadakilerle aynı olduğunu denetler.

İlk deneme (halka + çapraz yaprak) küçük boyda pusula simgesine benzedi;
kâse + iki yapraklı fide beslenme ve büyümeyi birlikte söylüyor ve 29 px'te
de okunuyor.

Kullanım: python3 tools/simge_uret.py           (icons/ klasörüne yazar)
          python3 tools/simge_uret.py /tmp/x    (başka klasöre)
Gereken: Pillow. Çizim 4 kat büyük yapılıp küçültülür (kenar yumuşatma).
"""
import math
import os
import sys
from PIL import Image, ImageDraw

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = (255, 138, 54)   # --grad-b
B = (194, 65, 12)    # degrade sonu, koyu turuncu
BEYAZ = (255, 255, 255, 255)
DAMAR = (232, 98, 32, 255)

# Geometri 100 birimlik kare içinde. Yaprak: kök (kx, ky), uzunluk L,
# genişlik W, açı (derece, ekran koordinatında saat yönü). Bir yanı
# %82 dar: simetrik mercek tohum ya da pusula ibresi gibi görünüyordu.
# Dikeyde 21,3–80 arasında: kutunun ortasına oturuyor (ilk çizimde 2 birim
# aşağıdaydı, simgede işaret alta kaymış görünüyordu).
KASE = dict(cx=50, ust=51, R=29, kenar=2.2, tasma=1.08)
SAP = dict(x=50, y1=49, y2=42, en=1.6)
YAPRAKLAR = [
  dict(kx=50, ky=42, L=27, W=13, aci=-50),
  dict(kx=50, ky=45, L=18, W=9, aci=-145),
]
# Antette boşluk kalmasın diye işaretin sınır kutusuna kırpılmış görünüm.
VIEWBOX = '17 20 66 61'
DAR = 0.82


def _r(v):
  return ('%.2f' % v).rstrip('0').rstrip('.')


def yaprak_yaricap(L, W):
  return (L * L / 4 + W * W / 4) / W   # kiriş L, sagitta W/2 olan yay


def svg_yollar():
  """İşaretin SVG yolları (100 birimlik viewBox). Damar yok: antette 1 pt'nin altında kalıyor."""
  k = KASE
  x1, x2 = k['cx'] - k['R'], k['cx'] + k['R']
  t1, t2 = k['cx'] - k['R'] * k['tasma'], k['cx'] + k['R'] * k['tasma']
  yollar = [
    'M%s %sA%s %s 0 0 0 %s %sZ' % (_r(x1), _r(k['ust']), _r(k['R']), _r(k['R']), _r(x2), _r(k['ust'])),
    'M%s %sH%sV%sH%sZ' % (_r(t1), _r(k['ust'] - k['kenar']), _r(t2), _r(k['ust']), _r(t1)),
    'M%s %sH%sV%sH%sZ' % (_r(SAP['x'] - SAP['en'] / 2), _r(SAP['y2']), _r(SAP['x'] + SAP['en'] / 2), _r(SAP['y1']), _r(SAP['x'] - SAP['en'] / 2)),
  ]
  for y in YAPRAKLAR:
    r = yaprak_yaricap(y['L'], y['W'])
    a = math.radians(y['aci'])
    uc = (y['kx'] + y['L'] * math.cos(a), y['ky'] + y['L'] * math.sin(a))
    # Yay x ekseni yaprak açısıyla döner; geniş yan önce, dar yan dönüşte.
    yollar.append('M%s %sA%s %s %s 0 0 %s %sA%s %s %s 0 0 %s %sZ' % (
      _r(y['kx']), _r(y['ky']),
      _r(r), _r(r), _r(y['aci']), _r(uc[0]), _r(uc[1]),
      _r(r), _r(r * DAR), _r(y['aci']), _r(y['kx']), _r(y['ky'])))
  return yollar


def svg_dosya():
  d = ''.join('<path d="%s"/>' % p for p in svg_yollar())
  return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + VIEWBOX + '" fill="currentColor">'
          '<!-- tools/simge_uret.py üretir; elle düzenleme -->' + d + '</svg>\n')


def _yaprak_cokgen(y):
  r = yaprak_yaricap(y['L'], y['W'])
  pts = []
  for i in range(61):
    x = y['L'] * i / 60
    h = math.sqrt(max(0.0, r * r - (x - y['L'] / 2) ** 2)) - (r - y['W'] / 2)
    pts.append((x, h))
  for i in range(61):
    x = y['L'] * (1 - i / 60)
    h = math.sqrt(max(0.0, r * r - (x - y['L'] / 2) ** 2)) - (r - y['W'] / 2)
    pts.append((x, -h * DAR))
  a = math.radians(y['aci'])
  return [(y['kx'] + p[0] * math.cos(a) - p[1] * math.sin(a),
           y['ky'] + p[0] * math.sin(a) + p[1] * math.cos(a)) for p in pts]


def isaret_ciz(d, n, olcek):
  """İşareti n×n tuvale, ortaya göre olcek oranında çizer."""
  s = n / 100 * olcek
  o = n / 2 * (1 - olcek)   # ölçek küçülünce ortada kalsın
  def p(x, y):
    return (o + x * s, o + y * s)
  k = KASE
  d.pieslice([*p(k['cx'] - k['R'], k['ust'] - k['R']), *p(k['cx'] + k['R'], k['ust'] + k['R'])], 0, 180, fill=BEYAZ)
  d.rectangle([*p(k['cx'] - k['R'] * k['tasma'], k['ust'] - k['kenar']), *p(k['cx'] + k['R'] * k['tasma'], k['ust'])], fill=BEYAZ)
  d.rectangle([*p(SAP['x'] - SAP['en'] / 2, SAP['y2']), *p(SAP['x'] + SAP['en'] / 2, SAP['y1'])], fill=BEYAZ)
  for y in YAPRAKLAR:
    d.polygon([p(x, yy) for x, yy in _yaprak_cokgen(y)], fill=BEYAZ)
    a = math.radians(y['aci'])
    bas = p(y['kx'] + y['L'] * 0.14 * math.cos(a), y['ky'] + y['L'] * 0.14 * math.sin(a))
    son = p(y['kx'] + y['L'] * 0.76 * math.cos(a), y['ky'] + y['L'] * 0.76 * math.sin(a))
    d.line([bas, son], fill=DAMAR, width=max(2, round(1.2 * s)))


def degrade(n):
  """Sol üstten sağ alta doğrusal degrade. Küçük çizilip büyütülür: doğrusal
  bir değişim çift doğrusal büyütmede bozulmuyor, piksel döngüsü 4096²'de
  dakikalar sürüyordu."""
  k = 64
  im = Image.new('RGBA', (k, k))
  px = im.load()
  for y in range(k):
    for x in range(k):
      t = (x + y) / (2 * (k - 1))
      px[x, y] = tuple(round(A[i] + (B[i] - A[i]) * t) for i in range(3)) + (255,)
  return im.resize((n, n), Image.BILINEAR)


def uret(hedef, boyut, ad, kose=False, olcek=1.0, alfa=True, sessiz=False):
  n = boyut * 4
  zemin = degrade(n)
  if kose:
    maske = Image.new('L', (n, n), 0)
    ImageDraw.Draw(maske).rounded_rectangle([0, 0, n - 1, n - 1], radius=round(n * 0.225), fill=255)
    zemin = Image.composite(zemin, Image.new('RGBA', (n, n), (0, 0, 0, 0)), maske)
  katman = Image.new('RGBA', (n, n), (0, 0, 0, 0))
  isaret_ciz(ImageDraw.Draw(katman), n, olcek)
  zemin.alpha_composite(katman)
  im = zemin.resize((boyut, boyut), Image.LANCZOS)
  if not alfa:
    im = im.convert('RGB')   # App Store simgesi saydamlık kabul etmiyor
  im.save(os.path.join(hedef, ad), optimize=True)
  if not sessiz:
    print(ad, boyut)


def uret_acilis(hedef, boyut=2732, karo=560):
  """iOS açılış görseli: koyu zemin (--bg, koyu tema varsayılan) ortasında
  simge karosu. Kabuğun hazır şablonu Capacitor'un kendi logosunu
  gösteriyordu. Ekran oranına göre kırpılır; karo ortada kaldığı için
  her iPhone/iPad'de görünür."""
  zemin = Image.new('RGBA', (boyut, boyut), (10, 8, 7, 255))
  gecici = os.path.join(hedef, '.karo.png')
  uret(hedef, karo, '.karo.png', kose=True, sessiz=True)
  k = Image.open(gecici).convert('RGBA')
  zemin.alpha_composite(k, ((boyut - karo) // 2, (boyut - karo) // 2))
  os.remove(gecici)
  zemin.convert('RGB').save(os.path.join(hedef, 'acilis-2732.png'), optimize=True)
  print('acilis-2732.png', boyut)


if __name__ == '__main__':
  hedef = sys.argv[1] if len(sys.argv) > 1 else os.path.join(KOK, 'icons')
  # Köşesiz ve saydamsız: iOS köşeyi kendisi yuvarlıyor; kendi köşemiz
  # iki kat yuvarlama ve köşelerde siyah üçgen bırakırdı.
  uret(hedef, 1024, 'icon-1024.png', alfa=False)
  uret(hedef, 180, 'apple-touch-icon.png', alfa=False)
  uret(hedef, 512, 'icon-512.png', kose=True)
  uret(hedef, 192, 'icon-192.png', kose=True)
  # Maskeli simgede Android kenarları kırpıyor; işaret orta %80'lik güvenli bölgede kalmalı.
  uret(hedef, 512, 'icon-maskable-512.png', olcek=0.8, alfa=False)
  uret_acilis(hedef)
  with open(os.path.join(hedef, 'isaret.svg'), 'w', encoding='utf-8') as f:
    f.write(svg_dosya())
  print('isaret.svg')
