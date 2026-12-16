# Tabulith GSM

**GSM haberleşme kayıtlarının teknik incelenmesi ve bilirkişi raporu taslağı üretimi.**

Tabulith GSM, Turkcell PDF ve Vodafone XLSX dökümlerini kullanıcının cihazında okuyan,
kayıtları operatör profillerine göre sınıflandıran ve kaynak sayfası/satırı bilgisini koruyan
bir bilirkişi raporu taslağı üreten web tabanlı, kurulabilir (PWA) uygulamadır.

Uygulama **sunucusuzdur**: dosyalar hiçbir sunucuya yüklenmez, harici bir yapay zekâ veya
analitik servisi kullanılmaz. Bütün okuma, analiz ve rapor üretimi tarayıcıda, Web Worker
içinde yapılır.

- Yayın adresi: `https://azmisahin-gov.github.io/Tabulith-GSM/`
- Bu depo yalnızca uygulamanın statik kodunu barındırır.

## Ne yapar?

1. **Dosyaları yükleyin** — bir veya birden fazla Turkcell PDF / Vodafone XLSX dosyası.
2. **Otomatik inceleme** — operatör, incelenen GSM hattı, kayıt sayısı, tarih aralığı ve kayıt
   türleri dosyalardan tespit edilir.
3. **Kayıtları ve bulguları görün** — kayıt tablosu, veri kalitesi göstergeleri ve uyarılar.
4. **Raporu hazırlayın** — eksik resmî bilgiler formda tamamlanır, görev kapsamı değerlendirilir.
5. **PDF / DOCX / XLSX indirin** — esas çıktı PDF'tir; eklerinde **bütün kayıtlar** yer alır.

## Desteklenen operatör profilleri

| Profil kimliği      | Operatör  | Girdi biçimi | Profil sürümü | Kod sözlüğü sürümü |
| ------------------- | --------- | ------------ | ------------- | ------------------ |
| `turkcell-tr-pdf`   | Turkcell  | PDF          | 1.2.2         | 2.0.0              |
| `vodafone-tr-xlsx`  | Vodafone  | XLSX         | 1.1.3         | 2.0.0              |

Sürümler uygulamada sabit yazılmaz; doğrudan kullanılan SDK profil nesnesinden okunur ve
raporda "İnceleme yöntemi" bölümünde gösterilir.

Sınıflandırma sınırları SDK'nın tanımladığı kadardır ve uygulama bunları genişletmez:

- **Turkcell PDF:** `voice`, `sms`, `mms`, `other` türleri. Yön yalnız profil sözlüğünde
  açıkça tanımlı kodlarda atanır (`14`, `18`, `40`, `26`, `36`, `41`, `43`, `10`, `90` …).
  Yönü tanımlanmayan kodlar (`30`, `80`, `50` …) **bilinmiyor** kalır ve kayıt inceleme
  durumuna ayrılır.
- **Vodafone XLSX:** yalnız `01` (giden sesli) ve `31` (giden SMS) tanımlıdır. Diğer kodlar
  tahmin edilmez; tür ve yön **bilinmiyor** olarak incelemeye ayrılır.
- **Veri oturumu:** Bu iki profilde doğrulanmış `data` eşlemesi yoktur. Uygulama veri
  oturumu üretmez ve veri grafiği çizmez. Kaynakta MMS veya diğer tanımlı türler varsa
  gerçek sınıflandırmasıyla gösterilir.
- **Saat dilimi:** Turkcell profilinde saat dilimi kaynak belgede bildirilir
  (`timezoneSource: source`). Vodafone XLSX dosyasında saat dilimi alanı yoktur; kullanılan
  `Europe/Istanbul` değeri **kullanıcı teyidine** dayanır ve rapor bunu açıkça yazar.

## Tabulith SDK entegrasyonu

Uygulama kendi ayrıştırıcısını veya kod sözlüğünü **tanımlamaz**. Doğrulanmış SDK paketleri
GitHub Release üzerinden edinilir, `SHA256SUMS` ile doğrulanır ve derleme sırasında uygulama
paketine dahil edilir.

- SDK sürümü: **v3.10.0** (`https://github.com/azmisahin-gov/tabulith/releases/tag/v3.10.0`)
- Kilit dosyası: [`sdk.lock.json`](sdk.lock.json) — paket adları, sürümleri ve SHA-256 özetleri
- İndirme/doğrulama: `node scripts/fetch-sdk.mjs` (yalnız doğrulama: `--check`)
- Paketler `vendor/` altına iner (depoya commit edilmez), `file:` bağımlılığı olarak kurulur.

Çalışma anında GitHub'a veya başka bir sunucuya istek atılmaz; tarayıcı yalnız kendi
origin'indeki statik varlıkları yükler.

Paket sürümü, profil sürümü ve sözlük sürümü ayrı kavramlardır; rapor her birini ayrı gösterir.

## Mimari

```
Kullanıcı dosyaları (File)
        │  (hiçbir ağ isteği yok)
        ▼
parse.worker.ts ── Tabulith SDK adaptörleri (adapter-pdf, adapter-xlsx)
        │           profile-turkcell-tr / profile-vodafone-tr
        │           kayıt → GsmRecord (kaynak sayfa/satır korunur)
        ▼
domain/ (saf TypeScript)  hat tespiti · özet · tekrar işaretleme · veri kalitesi
        ▼
report/model.ts  rapor modeli (PDF, DOCX ve HTML önizlemesi aynı modelden üretilir)
        ▼
report.worker.ts  pdf-lib · docx · SheetJS → indirilebilir dosyalar
```

- **React + TypeScript + Vite**, PWA (Workbox) ve iki Web Worker.
- Ağır işler (ayrıştırma ve rapor üretimi) ana thread dışında yürür; arayüz kilitlenmez.
- Rapor metni, tablolar ve grafikler tek bir modelden üretilir; önizleme ile indirilen belge
  aynı içeriği taşır.

### Rapor yapısı

0. Kapak ve **sayfa numaralı içindekiler**
1. Görevlendirme ve incelemenin konusu (görevlendirme metni aynen; kapsam değerlendirmesi/uyarı)
2. İncelemenin özeti (sade dilde hat bazında tablo ve öne çıkan veri kalitesi bulguları)
3. İncelenen belgeler (dosya adı, operatör, biçim, boyut, kapsam, hat, kayıt sayısı, SHA-256)
4. İnceleme yöntemi ve teknik dayanaklar (yardımcı yazılım, profil/sözlük sürümleri, alan
   eşlemesi, saat dilimi kaynağı, kayıtların kanıt değeri sınırları)
5. Genel inceleme özeti (sayımlar, dönem, yön dağılımı, sınırlı grafikler)
6. GSM hattı bazında inceleme (her hat ayrı alt bölüm)
7. Teknik bulgular ve değerlendirme (yalnız doğrulanabilir teknik olgular)
8. Veri kalitesi ve inceleme sınırları (uyarılar ve kayıt referansları, dosya ve kaynak birimi
   bazında muhasebe, atlama nedenleri, sayım karşılaştırması)
9. Gerekçeli teknik sonuç
10. **Ekler** — her hat ve kaynak dosya için ayrıntılı kayıt dökümü (yatay A4, tekrarlanan
    tablo başlıkları, kayıt referansları, ham kodlar, durum/uyarı, kaynak dosya ve konumu)

Her kayda rapor içinde tekil bir referans (`R-000001`) verilir; veri kalitesi bölümündeki
uyarılar bu referanslarla eşleştirilir.

Kapakta T.C. ve görevlendiren merci, dosya numarası, taraf bilgileri, görevlendirme tarihi ve
süresi, inceleme konusu, bilirkişi bilgileri ve rapor tarihi bulunur. Bilirkişi imza alanı
boş bırakılır.

## Raporun niteliği

Nihai PDF/DOCX bir ürün tanıtım belgesi değil, bilirkişinin kendi adına düzenlediği rapordur:

- Kapakta yalnız T.C., görevlendiren merci, dosya bilgileri, inceleme konusu, bilirkişi bilgileri
  ve rapor tarihi bulunur. Uygulama adı, sürümü, logosu veya "üretilmiştir" ifadesi kapakta yer
  almaz.
- Yöntem bölümünde kullanılan yardımcı yazılım ve SDK sürümü kısa ve tarafsız biçimde belirtilir;
  "kayıtlar bilirkişi tarafından kontrol edilmiştir" ifadesi yalnız bilirkişi son kontrolü
  tamamlandığında yazılır.
- PDF/DOCX yazar (author) alanı yalnız nihai raporda bilirkişi adıdır; teknik oluşturucu bilgisi
  gerçeğe uygun olarak korunur.

## Eksik bilgi ve taslak davranışı

Operatör dosyalarında mahkeme adı, dosya numarası, taraf, bilirkişi ve sicil bilgileri
bulunmaz. Uygulama bu bilgileri **uydurmaz**:

- Eksik alanlar raporda `[EKSİK — doldurulmalıdır]` olarak görünür ve taslak uyarısı basılır.
- Hat tespiti güvenilir değilse kullanıcı hattı doğrulamalıdır.
- Görev kapsamı değerlendirilmediyse veya "yazılı açıklama isteyeceğim" seçildiyse rapor
  `TEKNİK İNCELEME TASLAĞI — NİHAİ DEĞİL` olarak işaretlenir.
- Nihai işaretleme yalnız şu koşullarda mümkündür: bütün resmî alanlar dolu, her dosyanın
  incelenen hattı bilirkişi tarafından doğrulanmış, görev kapsamı **gerekçesiyle** yeterli
  bulunmuş, **bilirkişi son kontrolü ve benimseme onaylarının tamamı** verilmiş, kaynak
  muhasebesi tutarlı ve kayıtların kaynak konumu tam.
- Hat tespiti (arayan alanının en sık değeri) yalnız bir **öneridir**; yüksek güvende bile
  otomatik doğrulanmış sayılmaz. Hat tespit edilemeyen dosyalar `belirsiz:<dosya>` anahtarıyla
  ayrı tutulur; farklı dosyaların kayıtları yanlışlıkla birleştirilmez.
- Bilirkişi son kontrolü beş ayrı onaydan oluşur (dosyalar/hatlar, sayımlar/sınıflandırma, veri
  kalitesi, yöntem/sonuçlar, benimseme). Hiçbir onay otomatik işaretlenmez.
- Yine de rapor bilirkişinin imzası için hazırdır; sorumluluk bilirkişiye aittir. İmza alanı boş
  bırakılır.

İsteğe bağlı olarak görevlendirme yazısının PDF'i yüklenebilir. Metinden çıkarılan değerler
yalnız **öneri**dir, boş alanlara uygulanır ve kullanıcı tarafından doğrulanmalıdır.

## Kurulum ve geliştirme

Gereksinim: Node.js 20.19+ (CI'da 22).

```bash
npm install          # preinstall: SDK paketlerini indirir ve SHA-256 ile doğrular
npm run dev          # geliştirme sunucusu
npm run build        # tip denetimi + üretim derlemesi (base: /Tabulith-GSM/)
npm run preview      # derlenmiş uygulamayı yerelde açar
npm run sdk:verify   # vendor paketlerini yeniden doğrular
```

Yayın için `VITE_BASE` değişkeni kullanılır (varsayılan `/Tabulith-GSM/`).

### Yayın (GitHub Pages)

Yayın **canlıdır**: `https://azmisahin-gov.github.io/Tabulith-GSM/`

`.github/workflows/deploy.yml` her `main` gönderiminde testleri çalıştırır, proje yolu için
derler ve Pages'e dağıtır; elle çalıştırma (`workflow_dispatch`) da desteklenir.

Yeni bir çatalda tek seferlik kurulum gerekir: **Settings → Pages → Build and deployment →
Source: GitHub Actions**. Bu ayar yapılmadan dağıtım işi atlanır ve iş akışı bunu uyarı
olarak bildirir (CI kırmızı olmaz).

### Testler

```bash
npm test
```

Testler sentetik verilerle çalışır; depoda gerçek operatör kaydı bulunmaz. Kapsam:

- Turkcell PDF ve Vodafone XLSX ayrıştırma (SDK'nın gerçek adaptörleriyle)
- Üç dosyanın birlikte işlenmesi, üç hattın ayrı tutulması, karşı numaranın hat sayılmaması
- TİP kodu sınıflandırması, bilinmeyen kodların korunması, yön belirsizliği
- PDF sayfası / XLSX satırı kaynak izlenebilirliği
- Bildirilen kayıt sayısı ile hesaplanan sayının karşılaştırılması
- Tekrar işaretleme (silmeden), dosyalar arası olası eşleşme
- Rapor bölümleri, içindekiler, tablo numaraları, taslak/nihai kuralları, eksik alan ve eksik
  son kontrol davranışı, kapsam gerekçesi zorunluluğu, muhasebe/konum engelleri
- Kayıt referanslarının PDF ve DOCX metninde eksiksiz bulunması
- PDF (Türkçe karakter, sayfa numarası, eklerin tamamı), DOCX ve XLSX çıktılarının açılması
- 1.900 + 5.000 + 300 = 7.200 kayıtlık iş yükü
- Gizlilik taraması: izleme yok, harici URL yok, günlüğe kayıt verisi yazılmaz, tek `fetch`
  yalnız aynı origin'deki yazı tipini okur

## Bilinen sınırlar

- PDF.js bir Web Worker içinde kendi işçisini başlatamaz ve standart yazı tipi verilerini
  `document.baseURI` üzerinden ister (PDF.js'in main-thread varsayımı). Ayrıştırma
  uygulamanın kendi Worker thread'inde yürür, arayüz kilitlenmez. Gömülü yazı tipi olmayan
  PDF'lerde metin çıkarımı çalışır; glif genişlikleri PDF.js'in yedek ölçümüne dayanır.
- OCR kullanılmaz; taranmış (metin katmanı olmayan) PDF'ler okunamaz ve bu durum açıkça
  bildirilir.
- Şifreli XLSX/PDF desteği SDK'ya bağlıdır; uygulama parola istemez ve parola saklamaz.
- Veri oturumu (data) analizi bu sürümün kapsamı dışındadır.
- Bulut senkronizasyonu yoktur; inceleme dosyaları cihazın yerel belleğinde kalır.
- Numara sahipliği, kimlik, konum, kişi ilişkisi veya suç değerlendirmesi yapılmaz.

## Gizlilik

Ayrıntılı açıklama: [`GIZLILIK.md`](GIZLILIK.md). Özet:

- Backend yok, dosya yüklemesi yok, harici yapay zekâ yok, analitik yok, üçüncü taraf hata
  izleme yok, harici CDN yok.
- Service Worker yalnız uygulama kabuğunu önbelleğe alır; kaynak dosyalar, kayıtlar ve
  raporlar Cache Storage'a yazılmaz.
- `İncelemeyi temizle` düğmesi bellekteki kayıtları, dosya referanslarını ve uygulamanın
  kendi önbelleklerini (`tabulith-gsm` öneki) siler; aynı alandaki başka uygulamaların
  önbelleğine dokunmaz.

## Hukuki çerçeve

Rapor yapısı aşağıdaki kaynaklara göre kurulmuştur:

- Bilirkişilik Yönetmeliği m. 51 (görevlendirme kapsamı ve sorular) ve m. 56/1 (raporda
  bulunması gereken unsurlar)
- 6754 sayılı Bilirkişilik Kanunu m. 3 (bağımsızlık, tarafsızlık, görev sınırları, gizlilik,
  hukuki değerlendirme yapmama)
- Adalet Bakanlığı Bilirkişilerin Uyacağı Rehber İlkeler ve Bilirkişi Raporlarında Bulunması
  Gereken Standartlar

Uygulama resmî bir Bakanlık şablonu kullandığını iddia etmez; raporu Yönetmeliğin 56.
maddesinin birinci fıkrasındaki unsurlara göre kurar. Görevlendirme metninde kapsam ve özel teknik sorular
ayrıntılı değilse uygulama bunu gizlemez, kullanıcıya ve rapora uyarı olarak yazar; mahkemenin
sormadığı soruları üretmez.

## Üçüncü taraf bileşenler

| Bileşen | Lisans | Kullanım |
| --- | --- | --- |
| Tabulith SDK v3.10.0 | Apache-2.0 | Ayrıştırma, profiller, kayıt şeması |
| PDF.js (`pdfjs-dist`) | Apache-2.0 | PDF metin katmanı |
| `pdf-lib`, `@pdf-lib/fontkit` | MIT | PDF üretimi |
| `docx` | MIT | DOCX üretimi |
| `@e965/xlsx` (SheetJS türevi) | Apache-2.0 | XLSX okuma/yazma |
| React, Vite, Workbox | MIT | Arayüz, derleme, PWA |
| DejaVu Sans | Bitstream Vera / DejaVu lisansı | PDF yazı tipi (`src/assets/fonts/LICENSE-DejaVu.txt`) |

Uygulama, Tabulith SDK paketlerini GitHub Release üzerinden alır ve bütünlüğünü doğrular;
SDK kodunu kopyalayarak kendi ayrıştırıcısını oluşturmaz.

## Kullanım rehberi

Adım adım kullanım: [`KULLANIM.md`](KULLANIM.md).
