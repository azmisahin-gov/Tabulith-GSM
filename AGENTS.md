# AGENTS.md — Tabulith GSM deposu notları

Bu dosya, depoda çalışan ajanlar için kalıcı bağlam notlarıdır.

## Proje

Turkcell PDF ve Vodafone XLSX GSM dökümlerini tarayıcıda inceleyip bilirkişi raporu taslağı
(PDF/DOCX/XLSX) üreten PWA. Sunucu yok; dosyalar cihazda kalır.

## Komutlar

```bash
npm install        # preinstall: SDK paketlerini indirir + SHA-256 doğrular
npm run dev        # geliştirme
npm run build      # tsc --noEmit + vite build (base /Tabulith-GSM/)
npm test           # vitest (sentetik fixture'lar, gerçek SDK adaptörleri)
npm run lint       # eslint
npm run typecheck  # tsc --noEmit
npm run sdk:verify # vendor/*.tgz özetlerini doğrular
```

## Mimari sınırlar

- Ayrıştırma **yalnız** Tabulith SDK adaptörleri ve profilleriyle yapılır. Yeni parser veya
  kod sözlüğü yazılmaz; SDK kodu kopyalanmaz.
- Kayıtlar `src/domain/records.ts` içinde `ExportRecord` → `GsmRecord` olarak çevrilir; ham
  değerler korunur, tahmin yapılmaz.
- Rapor içeriği `src/report/model.ts` içinde tek modelde üretilir; PDF, DOCX ve HTML
  önizlemesi bu modeli tüketir. Metni iki yerde ayrı yazmayın.
- Ağır işler `src/workers/*.worker.ts` içinde yürür. Ana thread'de dosya ayrıştırma veya PDF
  üretimi yapılmaz.
- Ağ isteği eklemeyin. Tek izinli `fetch`, aynı origin'deki yazı tipi varlığını okuyan
  `report.worker.ts` içindedir; `tests/security.test.ts` bunu denetler.

## Gizlilik kuralları (testle korunur)

- `console.*` yok, izleme/analitik yok, harici URL sabiti yok, `XMLHttpRequest`/`sendBeacon`
  yok.
- Service Worker yalnız uygulama kabuğunu önbelleğe alır; `cacheId` ve önbellek adları
  `tabulith-gsm` önekiyle başlar.
- Kaynak dosya, kayıt veya rapor Cache Storage'a yazılmaz.

## Test verisi

Gerçek operatör kaydı, gerçek numara veya kişisel veri **commit edilmez**. Testler
`tests/fixtures/*.ts` içindeki sentetik üreticilerle çalışır.

## Rapor kuralları

- Eksik resmî bilgi uydurulmaz; `[EKSİK — doldurulmalıdır]` olarak görünür ve rapor taslak
  kalır (`src/domain/official.ts`).
- Kapsam tereddüdü varsa `SCOPE_WARNING` metni hem arayüzde hem raporda görünür.
- Hukuki nitelendirme, suç, kimlik, konum veya kişi ilişkisi değerlendirmesi eklenmez.

## Sürüm kaynağı

SDK sürümü `sdk.lock.json` içindedir; `src/app/sdk.ts` bu dosyayı okur. Profil ve sözlük
sürümleri çalışma anında profil nesnesinden alınır; elle yazılmaz.
