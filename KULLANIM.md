# Kullanım Rehberi — Tabulith GSM

Bu rehber, uygulamayı bilirkişi incelemesi için kullanan kişiyi adım adım yönlendirir.

Uygulama: `https://azmisahin-gov.github.io/tabulith-gsm/`

> Uygulama bir rapor **taslağı** üretir. Kayıtların doğruluğunu, incelemenin kapsamını,
> değerlendirmeyi ve raporu imzalamayı bilirkişi üstlenir.

## 0. Hazırlık

Elinizde şunlar olmalı:

- İncelenecek GSM dökümleri: Turkcell PDF ve/veya Vodafone XLSX (birden fazla dosya olabilir).
- Varsa görevlendirme yazısının PDF'i (isteğe bağlı; künye alanları için öneri üretir).
- Görevlendirme yazısındaki künye bilgileri: merci, dosya numarası, taraflar, tarih, süre,
  bilirkişi bilgileri.

Dosyalarınızı hazırlarken:

- PDF'in **metin katmanı** olmalıdır (taranmış görüntü PDF'ler okunamaz).
- XLSX dosyası şifreliyse uygulama parola istemez; şifresiz kopya kullanın.

## 1. Uygulamayı açın (ve isteğe bağlı olarak kurun)

1. Tarayıcıda adresi açın.
2. Kurmak için tarayıcı menüsünden **"Uygulamayı yükle"** / **"Ana ekrana ekle"** seçin.
3. İlk açılıştan sonra uygulama kabuğu çevrimdışı kullanılabilir. Üst çubuktaki durum
   göstergesi bağlantı durumunu gösterir.

Mobil, tablet ve masaüstünde çalışır. Büyük kayıt tabloları ve uzun rapor kontrolü için
masaüstü/tablet deneyimi daha rahattır.

## 2. Dosyaları yükleyin

1. **"İnceleme dosyalarını buraya bırakın"** alanına dosyaları sürükleyin veya
   **"Dosya seç"** düğmesini kullanın.
2. Dosyaları tek seferde veya sırayla ekleyebilirsiniz; hepsi aynı incelemede birleşir.
3. Yükleme biter bitmez uygulama dosyaları okur ve özet çıkarır.

Her dosya kartında şunları görürsünüz:

- Dosya adı, boyut, biçim, operatör, SHA-256 özetinin ilk karakterleri
- Okunan kayıt sayısı, kabul/inceleme dağılımı, kayıt dönemi, kapsam (PDF sayfa sayısı veya
  çalışma sayfası sayısı)
- **Tespit edilen GSM hattı** ve güven düzeyi

## 3. İncelenen hattı doğrulayın

Hedef hat, kaynak profilin tanımladığı belge bilgisine göre (arayan alanının en sık değeri)
belirlenir. Karşı numara hedef hat sayılmaz.

- **Güven: yüksek** — tespit yalnız bir öneridir; yine de kontrol edip doğrulamalısınız.
- **Güven: orta / düşük / hat tespit edilemedi** — hattı kontrol edin, gerekirse
  **"Hattı değiştir"** ile doğru numarayı yazın.

Her dosyada **"Hattı doğrula"** düğmesine basmalısınız. Otomatik doğrulama yoktur; hat
doğrulanmadan rapor nihai olarak işaretlenemez. Hat tespit edilemeyen dosyalar kendi belirsiz
anahtarıyla ayrı tutulur, farklı dosyaların kayıtları birleştirilmez. Dosya kartındaki **Kaldır** düğmesi
dosyayı incelemeden çıkarır.

## 4. Özeti ve veri kalitesini inceleyin

**İnceleme özeti** bölümünde gerçek değerler gösterilir: dosya sayısı, hat sayısı, toplam
kayıt, kabul edilen ve incelemeye ayrılan kayıtlar, ilk/son kayıt tarihi, tür dağılımı ve
hat bazında tablo.

**Veri kalitesi ve uyarılar** bölümünde:

- Tanınmayan TİP kodlu kayıtlar (tür/yön tahmin edilmez)
- Yönü belirlenemeyen kayıtlar
- Tarih/saat veya süre bilgisi eksik kayıtlar
- Aynı dosyada tekrar/benzerlik grubundaki kayıtlar (silinmez, işaretlenir)
- Farklı dosyalarda olası eşleşen kayıtlar
- İşleme alınmayan ve reddedilen satırlar
- Kaynakta bildirilen kayıt sayısı ile hesaplanan sayının karşılaştırması

## 5. Kayıtları kontrol edin

**Kayıtlar** bölümünde hat, tür, yön, durum ve numara ile filtreleme yapabilirsiniz. Her
kayıtta tarih/saat, tür, ham TİP kodu, yön, arayan, aranan, süre, kaynak dosya ve kaynak
konumu (PDF sayfası veya Excel satırı) görünür. İnceleme durumundaki kayıtlar vurgulanır.

## 6. Resmî bilgileri ve görev kapsamını girin

**Resmî bilgiler ve görev kapsamı** bölümünde zorunlu alanlar:

- Görevlendiren merci
- Dosya numarası
- Taraf bilgileri
- Görevlendirme tarihi ve süresi
- Bilirkişi adı, unvanı, sicil numarası
- Rapor tarihi
- Görevlendirme metni (yazıdaki inceleme konusu **aynen**)

Görevlendirme yazısının PDF'ini yüklediyseniz uygulama metinden öneri çıkarır ve yalnız boş
alanlara uygular. **Önerileri kontrol etmeden bırakmayın**; metinde bulunmayan bilgi
üretilmez.

Ardından görev kapsamını değerlendirin:

- **"Görevlendirme kapsamını yeterli buluyorum."** — mevcut belgelerle istenen inceleme
  yapılabiliyor. Bu seçenekte kısa bir **gerekçe** yazmanız zorunludur; gerekçe rapora aynen
  aktarılır.
- **"Görev sınırları hakkında yazılı açıklama isteyeceğim."** — Bilirkişilik Yönetmeliği
  m. 51 ve 54 kapsamında değerlendirilir; rapor taslak kalır.
- **"Henüz değerlendirmedim."** — rapor taslak kalır.

Görevlendirme metni "GSM kayıtlarının incelenmesi" gibi genel bir ifade içeriyorsa uygulama
şu uyarıyı gösterir ve rapora yazar:

> Görevlendirme metninde incelemenin kapsamı ve cevaplanması gereken özel teknik sorular
> ayrıntılı olarak belirtilmemiştir. Bilirkişilik Yönetmeliği'nin 51. maddesi ve 56. maddesinin
> birinci fıkrası ile Adalet Bakanlığının 2025 tarihli rehber ilkeleri çerçevesinde, görev
> sınırları hakkında tereddüt bulunması hâlinde görevlendiren merciden yazılı açıklama
> istenmesi değerlendirilmelidir.

Uygulama mahkemenin sormadığı soruları üretmez, görevlendirmeyi genişletmez ve görevlendirmenin
hukuken geçerli olup olmadığına karar vermez.

## 7. Bilirkişi son kontrolünü tamamlayın

**Bilirkişi son kontrolü ve benimseme** bölümünde beş onay bulunur. Hiçbiri otomatik
işaretlenmez:

1. İncelenen dosyaları ve dosyalarda tespit edilen GSM hatlarını kontrol ettim.
2. Kayıt sayımlarını, kayıt türlerini ve yön sınıflandırmalarını kontrol ettim.
3. Veri kalitesi uyarılarını ve incelemeye ayrılan kayıtları değerlendirdim.
4. Raporun teknik yöntemini ve teknik sonuçlarını kontrol ettim.
5. Bulguları kendi mesleki incelemem ve değerlendirmem olarak benimsiyorum.

Durum göstergesi şu adımları izler: dosyalar işleniyor → teknik inceleme tamamlandı →
bilirkişi kontrolü bekleniyor → kontrol edildi ve benimsendi → nihai rapor.

## 8. Raporu önizleyin ve indirin

**Rapor ve indirme** bölümünde rapor durumu gösterilir. Rapor, ancak bütün resmî alanlar dolu,
her dosyanın hattı doğrulanmış, kapsam gerekçesiyle yeterli, beş son kontrol onayı tamam,
kaynak muhasebesi tutarlı ve kayıt konumları tam ise **BİLİRKİŞİ RAPORU** olarak indirilebilir.
Bu koşullar tamamlanmadan indirme düğmeleri kapalıdır ve eksikler listelenir; uygulama taslak
belge üretmez.

Önizleme, indirilecek DOCX raporunun aynı bölümlerini gösterir. Kayıtların tamamı raporun
içinde değil, ayrı XLSX dökümünde yer alır.

İndirilecek dosyalar:

| Dosya | İçerik |
| --- | --- |
Tek tıkla **ZIP** indirilir; içinde iki dosya vardır:

| Dosya | İçerik |
| --- | --- |
| `Bilirkisi_Raporu.docx` | Rapor: kapak, içindekiler, 10 bölüm, imza alanı. Kayıt tabloları raporun içinde yer almaz. |
| `Ek_GSM_Kayitlari.xlsx` | Ayrıntılı kayıt dökümü: her kaynak dosya için ayrı sayfa, kayıt referansı, ham TİP/yön kodu, kaynak konumu ve açıklama. |

XLSX sayfaları A4 dikey, tek sayfa genişliğine sığacak biçimde hazırlanır; özet sayfası
rapor formunda başlık, künye, sayım, belge, hat ve veri kalitesi bölümlerini içerir.

İki düğme vardır: **Raporu indir** ve **Anonim nüshayı indir**. İkisi de aynı raporu DOCX ve XLSX
dosyalarıyla birlikte indirir; anonim nüshada künye bilgileri ve iletişim numaraları gizlenir.

Büyük dosyalarda DOCX ve XLSX üretimi birkaç saniye sürebilir; işlem arka planda yürür,
arayüz kilitlenmez.

### Anonim değerlendirme nüshası

Raporu bir dış değerlendirme sistemine veya uzmana vermek isterseniz **"Anonim nüshayı indir"**
düğmesini kullanın. Telefon numaraları asıl raporda tam olarak kalır; mahkemeye sunulan raporda
numaralar delilin kendisidir ve kayıtla birebir eşleşmelidir. Anonim nüshada maskelenir.
Bu nüshada:

- görevlendiren merci `… Cumhuriyet Başsavcılığı`, dosya numarası `2026/…`, taraf bilgileri,
  bilirkişi adı ve sicil numarası `…` olur;
- telefon numaraları sıra numarasıyla maskelenir; aynı abone numarası farklı yazımlarda da
  aynı maskeyi alır;
- dosya adları `Dosya-1.pdf`, `Dosya-2.xlsx` biçimine döner;
- operatör üst yazısının sayısı, tarihi ve abonelik bildirimi gizlenir;
- **kayıt sayıları, tür/yön dağılımı, tarihler, süreler, SHA-256 özetleri, kayıt referansları ve
  ek tablolarının yapısı birebir korunur.**

Belgede "anonim" veya "taslak" ibaresi yer almaz; rapor, künyesi gizlenmiş gerçek bir bilirkişi
raporu gibi okunur. Bu nedenle dış değerlendirme ve geri bildirim için uygundur.

## 9. İncelemeyi temizleyin

Raporu indirdikten sonra **"İncelemeyi temizle"** düğmesiyle:

- bellekteki bütün kayıtlar ve dosya referansları silinir,
- uygulamanın kendi önbellekleri (`tabulith-gsm` öneki) temizlenir.

Aynı alanda barındırılan başka uygulamaların önbelleklerine dokunulmaz.

## Sık karşılaşılan durumlar

| Durum | Anlamı ve yapılması gereken |
| --- | --- |
| "Dosya biçimi desteklenmiyor" | Yalnız Turkcell PDF ve Vodafone XLSX desteklenir. |
| "Beklenen sütun başlıkları bulunamadı" | Dosya düzeni profile uymuyor; doğru operatör dökümü olduğunu kontrol edin. |
| Hat "Güven: düşük" | Arayan alanı tutarsız; hattı elle girin ve doğrulayın. |
| Çok sayıda "inceleme" kaydı | Kaynakta tanımsız kodlar veya eksik alanlar var; raporun 8. bölümüne bakın. |
| "Kaynakta bildirilen sayı yok" | Vodafone dökümünde bildirilen toplam satırı yoktur; karşılaştırma yapılamaz. |
| XLSX dökümü çok büyük | Normaldir: döküm bütün kayıtları içerir. |

## Sınırlar

- Uygulama kişiler arasındaki ilişki, suç, kimlik, konum veya davranış değerlendirmesi yapmaz.
- Karşı numaralar hat sahipliği veya kimlik bilgisi olarak sunulmaz.
- Veri oturumu analizi bu sürümde yoktur.
- Bir cihazdaki inceleme diğer cihazlara otomatik aktarılmaz.
