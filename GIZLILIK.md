# Gizlilik ve Veri İşleme Açıklaması — Tabulith GSM

Bu belge, Tabulith GSM uygulamasının hangi veriyi nasıl işlediğini açıklar.

## Özet

- Uygulamanın **sunucusu yoktur**.
- Kaynak dosyalar (Turkcell PDF, Vodafone XLSX) hiçbir sunucuya **yüklenmez**.
- Dosya okuma, sınıflandırma ve rapor üretimi kullanıcının tarayıcısında yapılır.
- Harici yapay zekâ servisi, analitik, reklam veya hata izleme hizmeti kullanılmaz.
- Üretilen raporlar ve çıkarılan kayıtlar **varsayılan olarak kalıcı saklanmaz**.

## 1. Hangi veriler işlenir?

| Veri | Nerede işlenir | Nereye gider |
| --- | --- | --- |
| Kaynak PDF/XLSX dosyası | Tarayıcı belleği ve Web Worker | Hiçbir yere |
| Çıkarılan GSM kayıtları | Tarayıcı belleği (yalnız oturum süresince) | Hiçbir yere |
| Görevlendirme yazısı PDF'i (isteğe bağlı) | Tarayıcı belleği, metin çıkarımı | Hiçbir yere |
| Kullanıcının girdiği künye bilgileri | Tarayıcı belleği | Hiçbir yere |
| Üretilen DOCX/XLSX | Tarayıcı belleği, indirme akışı | Kullanıcının cihazı |

Kayıtlar hiçbir günlüğe (console, hata günlüğü, telemetri) yazılmaz. Kaynak kodda `console`
çağrısı bulunmaz; bu durum otomatik testle denetlenir.

## 2. Ağ trafiği

Uygulama yalnız kendi origin'indeki statik dosyaları ister:

- Uygulama kabuğu (HTML, JS, CSS, simgeler),
- PDF ayrıştırma için PDF.js varlıkları (işçi betiği ve standart yazı tipi verileri).

Bu isteklerde dosya içeriği, kayıt, numara veya rapor verisi **gönderilmez**. İstekler
`GET`'tir ve gövde taşımaz. Harici CDN, harici API, harici yazı tipi sunucusu veya harici
yapay zekâ servisi kullanılmaz.

> GitHub Pages, barındırma sağlayıcısı olarak ziyaretçi IP adreslerini güvenlik amacıyla
> kaydedebilir. Bu kayıt uygulamanın işlevinin parçası değildir ve uygulama tarafından
> erişilemez.

## 3. Service Worker ve önbellek

Service Worker yalnız **uygulama kabuğunu** önbelleğe alır:

- Önbellek adları `tabulith-gsm` önekiyle başlar (`cacheId: "tabulith-gsm"`).
- Kaynak PDF/XLSX dosyaları, çıkarılan kayıtlar ve üretilen raporlar Cache Storage'a
  **yazılmaz**.
- Önbellek temizliğinde yalnız kendi önekiyle başlayan kayıtlar silinir; aynı `github.io`
  alanındaki başka uygulamaların önbelleklerine dokunulmaz.
- İlk çevrimiçi açılıştan sonra uygulama kabuğu ve rapor üretimi çevrimdışı çalışır.
- Yeni sürüm hazır olduğunda kullanıcıya bildirim gösterilir; güncelleme kullanıcı onayıyla
  uygulanır.

## 4. Saklama ve silme

- Varsayılan olarak dosyalar ve kayıtlar **kalıcı saklanmaz**; sayfa yenilendiğinde bellekten
  silinir.
- `İncelemeyi temizle` düğmesi:
  - bellekteki bütün kayıtları ve dosya referanslarını siler,
  - görevlendirme yazısından çıkarılan metni siler,
  - uygulamanın kendi önbelleklerini temizler,
  - indirilmiş raporlara dokunmaz (onlar kullanıcının cihazındaki dosyalardır).
- `Künye bilgilerini temizle` düğmesi, forma yazılan resmî bilgileri ve kapsam seçimini siler.
- Yerel kalıcı kayıt (ör. IndexedDB) bu sürümde kullanılmaz. Eklenirse yalnız kullanıcı açıkça
  seçtiğinde etkinleşir ve incelemeyi tamamen silme seçeneği bulunur.

## 4a. Anonim değerlendirme nüshası

Raporu dış değerlendirmeye vermek için "Anonim nüshayı indir" düğmesi kullanılabilir. Bu nüsha
yalnız tanımlayıcı metinleri gizler:

- görevlendiren merci, dosya numarası, taraf bilgileri, bilirkişi adı ve sicil numarası `…`
  biçiminde gizlenir,
- telefon numaraları (sıra numarasıyla maskelenir; aynı abone numarası farklı yazımlarda da
  aynı maskeyi alır),
- dosya adları (`Dosya-1.pdf` …).

Kayıt sayıları, sınıflandırmalar, tarih aralıkları, SHA-256 özetleri, kayıt referansları ve
eklerin yapısı değiştirilmez. Maskeleme cihazda yapılır; hiçbir veri dışarı gönderilmez.

## 5. Cihazlar arası kullanım

PWA her cihaza ayrı kurulur. İnceleme dosyaları cihazın yerel belleğinde bulunduğundan bir
cihazdaki inceleme diğer cihazlara otomatik aktarılmaz. Bulut senkronizasyonu veya merkezi
kayıt sistemi bu sürümün kapsamı dışındadır.

## 6. Depo ve test verileri

- Depoda gerçek operatör kaydı, gerçek telefon numarası veya kişisel veri bulunmaz.
- Testler, çalışma anında üretilen **sentetik** PDF/XLSX dosyalarıyla yapılır; bu dosyalar
  depoya commit edilmez.
- Uygulama kodu, kaynak dosyaları veya kayıtları GitHub deposuna yazmaz.

## 7. Üçüncü taraf bileşenler

Ayrıştırma Tabulith SDK (Apache-2.0) ile yapılır. PDF okuma PDF.js (Apache-2.0), DOCX üretimi
docx (MIT), XLSX üretimi ExcelJS (MIT) ile yapılır. @e965/xlsx (Apache-2.0) yalnız testlerde
XLSX okuma ve doğrulama için kullanılır.
Bütün bileşenler derleme sırasında uygulama paketine dahil edilir; çalışma anında harici
kaynaktan kod yüklenmez.

SDK paketleri GitHub Release üzerinden indirilir ve `SHA256SUMS` ile doğrulanır
(`sdk.lock.json`, `scripts/fetch-sdk.mjs`).

## 8. Sorumluluk sınırı

Uygulama teknik incelemenin bütün bölümlerini ve kayıt eklerini hazırlar. Nihai rapor etiketi
yalnız bilirkişi son kontrolü ve benimseme onaylarından sonra verilir; imza alanı boş kalır.
Teknik tespitlerin doğruluğu, incelemenin kapsamı, mesleki değerlendirme ve raporun imzalanması
bilirkişinin sorumluluğundadır. Uygulama hukuki
nitelendirme veya suç değerlendirmesi yapmaz.
