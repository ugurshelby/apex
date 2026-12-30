# Apex

[![CI](https://github.com/ugurshelby/apex/actions/workflows/ci.yml/badge.svg)](https://github.com/ugurshelby/apex/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Resmî olmayan, ticari amaç gütmeyen bir Formula 1 veri mühendisliği vitrini. Çoklu kaynak beslemesi, deterministik yedekleme, canlı zamanlama eşgüdümü ve istatistiksel modellemeyi tek bir Next.js 16 + Supabase sisteminde kanıtlar.

Canlı: [apex-blond-alpha.vercel.app](https://apex-blond-alpha.vercel.app) · Mühendislik notları: [ugurshelby.github.io/apex](https://ugurshelby.github.io/apex/) · English: [README.md](README.md)

## Teknik olarak öne çıkanlar

1. **Pilot ile aracı ayırma modeli ([`/insights`](https://apex-blond-alpha.vercel.app/tr/insights))**
   - **Sorun:** Puan ve galibiyet sayıları, farklı kural dönemleri ve müşteri şasileri arasında pilot becerisi ile araç performansını birbirine karıştırır.
   - **Yaklaşım:** Blom normal skorlarına çapraz rastgele etkiler (`araç = sezon + üretici + katılımcı`, `pilot`) uygular. Seyrek LDL^T **Henderson karma model denklemleri / REML ile BLUP** çözer; analitik gradyanı Takahashi seçili tersi ve projeksiyonlu BFGS ile hesaplar. Sıralamayı en büyük bağlı takım arkadaşı bileşeniyle sınırlar, belirsizliği parametrik bootstrap ve Cholesky Monte Carlo çekimleriyle ölçer, 2000 sonrası için ileri zincirli (forward-chaining) takım arkadaşı düellolarında örneklem dışı doğrular. Çıktı F1DB'den önceden hesaplanır ve `/insights` sayfasında yayımlanır.
   - **Kanıt:** [`lib/insights/model.ts`](lib/insights/model.ts), [`lib/insights/archive.ts`](lib/insights/archive.ts), [`lib/insights/validation.ts`](lib/insights/validation.ts), [`scripts/build-driver-car-model.ts`](scripts/build-driver-car-model.ts) · Testler: [`tests/insights-model.test.ts`](tests/insights-model.test.ts), [`tests/insights-data.test.ts`](tests/insights-data.test.ts).

2. **Üç kademeli okuma yedeği, stale-while-revalidate ve sistem sağlığı ([`/system`](https://apex-blond-alpha.vercel.app/tr/system))**
   - **Sorun:** Gönüllü F1 API'leri oran sınırına takılır, yarış sonrası gecikir ya da kesilir; sayfalar yavaş dış isteklere takılmamalı ve bozulmayı gizlememelidir.
   - **Yaklaşım:** F1 okumaları Supabase `f1_snapshots` (Kademe 1) -> varsa derleme zamanı statik JSON (Kademe 2) -> yalnızca güncel sezon için SSRF beyaz listeli `/api/f1-season` proxy'si (Kademe 3) sırasını izler. Bayat ama yeni satırlar **stale-while-revalidate** ile hemen sunulur, yenileme yanıt sonrası Next.js `after()` içinde koşar. Kademe 2/3 sayaçları, cron sonuçları (atomik Lua `EVAL`) ve kaynak gecikme yüzdelikleri Upstash Redis'e yazılır; `/system` bunları sıkı Zod beyaz listesiyle gösterir.
   - **Kanıt:** [`lib/data/f1.ts`](lib/data/f1.ts), [`lib/data/snapshotRefresh.ts`](lib/data/snapshotRefresh.ts), [`lib/observe/tier.ts`](lib/observe/tier.ts), [`lib/observe/upstream.ts`](lib/observe/upstream.ts), [`lib/health/report.ts`](lib/health/report.ts), [`lib/health/checks.ts`](lib/health/checks.ts) · Testler: [`tests/f1-read-fallback.test.ts`](tests/f1-read-fallback.test.ts), [`tests/read-tier.test.ts`](tests/read-tier.test.ts), [`tests/system-report.test.ts`](tests/system-report.test.ts).

3. **Canlı zamanlama single-flight eşgüdümü ve çağrı bütçesi ([`/live`](https://apex-blond-alpha.vercel.app/tr/live))**
   - **Sorun:** Canlı seansta birden fazla sunucusuz örneğin eşzamanlı sorgulaması OpenF1'in dakikada 60 istek sınırını hızla aşar.
   - **Yaklaşım:** Süreç içi istek birleştirmeyi iki katmanlı bellekle birleştirir: 2 sn L1 bellek ile paylaşımlı Upstash Redis durumu ve silinmeyen `SET NX PX` **single-flight** kilidi. Yedi uç nokta grubu kademeli periyotlarla, satır bazlı Zod doğrulaması, 429 üstel geri çekilme ve 54/60 istek/dk yumuşak/sert tavanlarla çalışır.
   - **Kanıt:** [`lib/live/engine.ts`](lib/live/engine.ts), [`lib/live/cadence.ts`](lib/live/cadence.ts), [`lib/live/store.ts`](lib/live/store.ts), [`app/api/live-timing/route.ts`](app/api/live-timing/route.ts) · Testler: [`tests/live-budget.test.ts`](tests/live-budget.test.ts), [`tests/live-engine.test.ts`](tests/live-engine.test.ts).

4. **Deterministik tekrar motoru ve ikili `APXM` hareket kodeği ([`/live`](https://apex-blond-alpha.vercel.app/tr/live))**
   - **Sorun:** Canlı seans dışında telemetri akmaz; 20 aracı 60 fps ile React state üzerinden çizmek gereksiz render yükü ve büyük JSON paketleri üretir.
   - **Yaklaşım:** Supabase Storage `replay` kovasındaki paketler (ve yerleşik 2026 Meksika GP paketi), deterministik 4 sn zamanlama kareleri (`replayStateAt`) ile 16-bit paketli `APXM` 2 Hz ikili hareket parçaları sunar (14-bit pist ilerlemesi, DRS biti, pist dışı biti, `0xFFFF` eksik işareti). Tarayıcı hareket verisini React state dışında harici store (`useSyncExternalStore` + `requestAnimationFrame`) ile okur; tekrar modu yarış, yıl ve kaynağı açıkça etiketler.
   - **Kanıt:** [`lib/replay/motionCodec.ts`](lib/replay/motionCodec.ts), [`lib/replay/stateAt.ts`](lib/replay/stateAt.ts), [`lib/replay/mode.ts`](lib/replay/mode.ts), [`lib/replay/client/raceStore.ts`](lib/replay/client/raceStore.ts) · Testler: [`tests/replay-motion-codec.test.ts`](tests/replay-motion-codec.test.ts), [`tests/replay-engine-core.test.ts`](tests/replay-engine-core.test.ts).

5. **Olgu korumalı haber/hikâye üretimi ve compare-and-swap yazımı**
   - **Sorun:** Dil modelleri sayı veya isim uydurabilir, kaynak cümleleri kopyalayabilir; eşzamanlı cron ve watchdog işleri kesinleşmiş yarış verisini geçici veriyle ezebilir.
   - **Yaklaşım:** Beş RSS akışı geçişsiz (non-transitive) kümelenir ve toplu hâlde Vertex AI (günde 16 çağrı Redis sınırı, kapalı başarısızlık) -> Gemini -> Groq sırasıyla yeniden yazılır. Her metin 7 kelimelik kopya kontrolü ile `factGuard` süzgecinden geçer (başlıktaki tüm sayılar ve bilinen F1 adları kaynaklarda bulunmalıdır). Yarış hikâyeleri (`race_stories`) kanonik olguları SHA-256 ile özetler ve SQL **compare-and-swap** (`facts_hash` ve `source_final`) ile güncellenir; geçici veri kesinleşmiş satırın üstüne yazılmaz.
   - **Kanıt:** [`lib/news/rewrite.ts`](lib/news/rewrite.ts), [`lib/news/factGuard.ts`](lib/news/factGuard.ts), [`lib/news/stories.ts`](lib/news/stories.ts), [`lib/pulse/buildStory.ts`](lib/pulse/buildStory.ts), [`lib/pulse/narrate.ts`](lib/pulse/narrate.ts) · Testler: [`tests/news-rewrite-guard.test.ts`](tests/news-rewrite-guard.test.ts), [`tests/pulse-build-story.test.ts`](tests/pulse-build-story.test.ts), [`tests/pulse-narrate.test.ts`](tests/pulse-narrate.test.ts).

6. **SSRF korumalı görsel yoklama ve lisans beyaz listesi**
   - **Sorun:** RSS kapak bağlantıları güvenilmez ağ girdisidir (SSRF ve DNS-rebinding riski); Wikimedia Commons'ta yeniden kullanıma kapalı dosyalar da bulunur.
   - **Yaklaşım:** `safeFetch` özel/ayrılmış IPv4 ve IPv6 aralıklarını engeller, her yönlendirme adımında doğrulanan IP'yi sabitler, yönlendirme sayısını sınırlar ve farklı kökenlerde hassas başlıkları temizler. Medya eşitlemesi yalnız CC BY, CC BY-SA, CC0 ve Kamu Malı dosyaları kabul eder; yalnız Wikimedia yükleme sunucularından boyut ve piksel sınırı altında indirir, `sharp` ile WebP türevlerine dönüştürür ve atıfla birlikte Supabase Storage'dan sunar.
   - **Kanıt:** [`lib/security/safeFetch.ts`](lib/security/safeFetch.ts), [`lib/media/license.ts`](lib/media/license.ts), [`lib/media/process.ts`](lib/media/process.ts), [`app/api/media/route.ts`](app/api/media/route.ts) · Testler: [`tests/safe-fetch.test.ts`](tests/safe-fetch.test.ts), [`tests/media-license.test.ts`](tests/media-license.test.ts), [`tests/media-process.test.ts`](tests/media-process.test.ts).

## Veri akışı

```mermaid
flowchart LR
  subgraph Sources["Dış kaynaklar"]
    F1DB["F1DB sürümleri"]
    JOL["Jolpica API"]
    OF1["OpenF1 API"]
    OM["Open-Meteo"]
    RSS["5 RSS akışı + Vertex / Gemini / Groq"]
    WM["Wikimedia Commons"]
  end

  subgraph Sched["Zamanlayıcılar ve 4 cron rotası"]
    QS["Upstash QStash + Vercel günlük yedek"]
    CF1["/api/cron/sync-f1"]
    CNW["/api/cron/sync-news"]
    CMD["/api/cron/sync-media"]
    CWD["/api/cron/notify-sessions (watchdog)"]
  end

  subgraph State["Kalıcı depolama ve eşgüdüm"]
    PG["Supabase Postgres (12 tablo)"]
    ST["Supabase Storage (media, replay)"]
    RD["Upstash Redis (canlı kilit, gözlem, sınır)"]
    DATA["Depodaki data/ (tarihçe, insights, telemetri)"]
  end

  subgraph App["Next.js 16 App Router (EN + /tr)"]
    API["Açık API'ler (/api/f1-season, /api/live-timing, /api/media)"]
    RSC["RSC okuma katmanı (lib/data, lib/health, lib/replay, lib/insights)"]
    UI["Sayfalar (/, /live, /system, /insights, /season, /drivers, /teams, /circuits, /news, /anthology, /machinery)"]
  end

  F1DB -->|"seed ve çevrimdışı model"| PG
  F1DB -->|"çevrimdışı üretim"| DATA
  QS --> CF1 & CNW & CMD & CWD
  JOL & OF1 & OM --> CF1 --> PG
  RSS --> CNW --> PG
  WM --> CMD --> ST
  CMD --> PG
  CWD --> PG
  OF1 -->|"single-flight + bütçe"| API
  PG & ST & RD --> API
  PG & ST & RD & DATA --> RSC
  API -->|"Kademe 3 güncel sezon"| RSC
  RSC --> UI
```

## Yerel kurulum

Node 24 gerektirir ([`.nvmrc`](.nvmrc)). Tüm ortam değişkenleri [`.env.example`](.env.example) dosyasındadır.

```bash
git clone https://github.com/ugurshelby/apex.git
cd apex
npm install
cp .env.example .env.local
```

[`next.config.ts`](next.config.ts) açılışta [`lib/env.ts`](lib/env.ts) üzerinden `NEXT_PUBLIC_SUPABASE_URL` (`https://` adresi) ve `NEXT_PUBLIC_SUPABASE_ANON_KEY` (boş olmayan metin) alanlarını doğrular. Hiç gerçek anahtar kullanmadan çalıştırmak için `.env.local` içine CI'daki etkisiz yer tutucular yazılır:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://ci-placeholder.invalid
NEXT_PUBLIC_SUPABASE_ANON_KEY=ci-placeholder
npm run dev
```

Gerçek anahtar olmadan çalışanlar: `/insights` (depodaki model çıktısı), `/live` (yerleşik 2026 Meksika GP tekrar paketi), `/anthology`, `/machinery`, `/tech-glossary`, `/about`, `/media-sources`, tarihsel `/drivers`, `/teams` ve `/grid` sayfaları (`data/history/` altındaki F1DB dizini) ile güncel sezon `/`, `/season` ve `/circuits` sayfaları (`/api/f1-season` üzerinden anahtarsız Jolpica yedeği). `/system` uydurma veri üretmeden `unknown`/`down` gösterir; `/news` yalnızca Postgres okuduğu için boş durumunu gösterir. `npm test`, `npm run lint` ve `npm run typecheck` hiçbir ortam değişkeni olmadan çalışır.

## Kalite kapıları

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) `main` dalına açılan PR'larda ve `main` ile `wip/**` itmelerinde çalışır:

- **`verify` (Node 24, etkisiz Supabase yer tutucuları):** `npm ci` -> `npm audit --omit=dev --audit-level=high` -> `npm run lint` (`eslint --max-warnings=0`) -> `npm run typecheck` (`tsc --noEmit`) -> `npm test` (140 Vitest test dosyası) -> `npm run build`.
- **`semgrep`:** `semgrep scan --config p/owasp-top-ten --config p/typescript --config p/nextjs --config p/secrets --error --metrics=off --exclude mobile`.

[`.github/workflows/security-audit.yml`](.github/workflows/security-audit.yml) her pazartesi 06:00 UTC'de üretim bağımlılık denetimini çalıştırır. Dört cron iş akışı (`sync-f1-race-aware.yml`, `sync-news.yml`, `sync-media.yml`, `notify-sessions.yml`), `qstash-sync.yml` ve `lighthouse.yml` yalnızca `workflow_dispatch` ile elle tetiklenir; canlı zamanlama Upstash QStash ([`lib/cron/qstashSchedules.ts`](lib/cron/qstashSchedules.ts)) ve iki günlük Vercel Cron yedeği ([`vercel.json`](vercel.json)) üzerinden yürür.

## Bilinen sınırlar

- **Playwright E2E henüz yok (planlı):** `@playwright/test` yalnızca `scripts/capture-screenshots.ts` görsel yakalama aracı için kuruludur; tarayıcı hata senaryosu testleri (`e2e/`) henüz eklenmemiştir.
- **Service worker kaydı yok:** `public/sw.js` depoda durur ancak hiçbir yerde kaydedilmez; yalnızca `app/manifest.ts` etkindir.
- **Olgu koruma sınırı:** [`lib/news/factGuard.ts`](lib/news/factGuard.ts) sayı ve bilinen F1 adlarını kaynaklarla karşılaştırır; iki isim de kaynakta geçiyorsa özne-nesne değişimini yakalayamaz.
- **Canlı OpenF1 erişimi:** Devam eden seansta gerçek zamanlı akış için `OPENF1_USERNAME` ve `OPENF1_PASSWORD` gerekir; yoksa `/live` deterministik tekrarda kalır ya da kilitli yedek panelini gösterir.
- **Redis yoksa kademeli düşüş:** Upstash Redis tanımlı değilse oran sınırlama, cron kilidi ve canlı eşgüdüm örnek içi belleğe düşer; Vertex AI sınırı kapalı başarısız olarak ücretsiz Gemini/Groq zincirine geçer; `/system` cron ve yedek metrikleri için `unknown` gösterir.
- **Model varsayımları:** Pilot/araç modeli sınıflandırılmamış yarışları dışlar; yaş eğrisi, pilot-araç etkileşim terimi, ıslak zemin ayrımı ve takım emirleri modelde yer almaz.
- **Statik ve dinamik veri ayrımı:** Sezon, tur ve canlı sıralama durumu [`lib/f1Calendar.ts`](lib/f1Calendar.ts) ve veritabanı anlık görüntülerinden gelir; türetilmiş arşivler (`data/history/`, `data/insights/`, `data/circuits/telemetry/`) ile editöryel veri setleri (`data/drivers/`, `data/teams/`, `data/machinery/`, `data/stories/`, `config/team-colors.ts`) depoda tutulur.

## Veri kaynakları ve lisanslar

- **F1DB** (CC BY 4.0) — tarihsel arşiv seed'i, depodaki tarihçe dizini ve karma model girdisi.
- **Jolpica / Ergast API** (CC BY-NC-SA 4.0) — güncel sezon takvimi, puan durumu, yarış, sıralama, sprint ve pit stop verisi.
- **OpenF1** (CC BY-NC-SA 4.0) — canlı zamanlama, seans sonrası geçici sonuçlar, yarış yönetimi, tur verisi ve tekrar paketleri.
- **Open-Meteo** (CC BY 4.0) — ileriye dönük pist hava tahmini ve koordinattan saat dilimi çözümü.
- **Wikimedia Commons** — CC BY, CC BY-SA, CC0 ve Kamu Malı pilot, araç ve pist fotoğrafları (WebP'ye dönüştürülüp atıfla sunulur).
- **RSS akışları** (The Race, Autosport, Motorsport.com, BBC Sport F1, RaceFans) — kaynak bağlantılı özgün EN/TR özetlere kümelenir (7 gün saklama).
- **Antoloji hikâye görselleri** (`public/stories/`) — kaynak kayıtları [`data/stories/image-credits.ts`](data/stories/image-credits.ts) dosyasındadır ve `/media-sources` sayfasında listelenir.

Diğer belgeler: [`docs/README.md`](docs/README.md), [`docs/PRODUCT.md`](docs/PRODUCT.md), [`docs/reference/mimari.md`](docs/reference/mimari.md).

## Bağımsızlık bildirimi

Apex bağımsız, resmî olmayan ve ticari amaç gütmeyen bir mühendislik projesidir. Formula 1, FIA veya herhangi bir takım, pilot ya da sponsorla bağlantısı yoktur; adlar ve markalar yalnızca betimleyici olarak kullanılır. Eski yasal rotalar (`/disclaimer`, `/privacy`, `/terms`, `/dmca`) kalıcı olarak `/about` sayfasına yönlenir.

## Lisans

Kaynak kod [MIT Lisansı](LICENSE) ile lisanslıdır. Üçüncü taraf görseller, dış veri setleri (CC BY-NC-SA 4.0 ticari olmayan kullanım koşulları dâhil) ve ticari markalar kendi lisans ve haklarına tabidir.
