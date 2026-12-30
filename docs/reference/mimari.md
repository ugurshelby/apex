# Mimari — Apex

> Formula 1 veri orkestrasyonu ve mühendislik vitrini. Next.js 16 App Router + Supabase (PostgreSQL & Storage) + Upstash (Redis & QStash) + çok kaynaklı dış F1 veri entegrasyonu. Bu belge backend mimarisini, veri tabanını, API/cron katmanını, okuma/gözlem/tekrar/analiz modüllerini ve veri akışını anlatır.
> **Temel Amaç ve Vizyon:** [`docs/vision/apex-vision.md`](../vision/apex-vision.md).

---

## 1. Teknoloji Yığını

| Katman | Teknoloji |
|---|---|
| Framework | Next.js **16.4.6** (App Router, RSC, `proxy.ts`), React **19.2.4** |
| Dil | TypeScript 5 |
| Veri tabanı ve depolama | Supabase (PostgreSQL + PostgREST + RLS + Storage `media` ve `replay` kovaları) |
| Stil | Tailwind CSS 4 |
| Animasyon | framer-motion 12 |
| Doğrulama / Medya / Ayrıştırma | Zod 4, `sharp`, `htmlparser2`, `fflate` |
| Hata izleme | Sentry (`@sentry/nextjs`) — `withSentryConfig`, `tunnelRoute: /monitoring` |
| Telemetri | Vercel Analytics + Speed Insights |
| Koordinasyon ve oran sınırlama | Upstash Redis (canlı zamanlama kilidi/durumu, cron kilidi, gözlemlenebilirlik, oran sınırlama, Vertex günlük tavanı) + bellek içi yedek |
| Zamanlama / Deploy | Vercel (`main` otomatik deploy, [`vercel.json`](../../vercel.json) içinde 2 günlük yedek cron) + Upstash QStash ([`lib/cron/qstashSchedules.ts`](../../lib/cron/qstashSchedules.ts) içinde 4 zamanlama) |
| Test | Vitest (140 birim/bileşen test dosyası, `tests/`). Playwright E2E paketi planlıdır (`@playwright/test` yalnızca [`scripts/capture-screenshots.ts`](../../scripts/capture-screenshots.ts) için kullanılır) |

**Veri kaynağı ayrımı:** Sezon/tur/"hangi sezon güncel" kararlarının tamamı [`lib/f1Calendar.ts`](../../lib/f1Calendar.ts) üzerinden geçer (`CURRENT_SEASON = new Date().getUTCFullYear()`, `F1_SEASON_MIN = 1950`, `DRS_LAST_SEASON = 2025`); dinamik sezon, takvim ve sıralama verisi anlık görüntülerden okunur. Türetilmiş arşiv dizinleri (`data/history/`, `data/insights/driver-car.json`, `data/circuits/telemetry/`, `data/records/index.json`) ve editöryel veri setleri (`data/drivers/`, `data/teams/`, `data/machinery/`, `data/stories/`, `data/glossary/`, `config/team-colors.ts`) depoda tutulur.

---

## 2. Mimari Genel Bakış

```
┌───────────────────────────────────────────────────────────────────────────┐
│  DIŞ KAYNAKLAR                                                            │
│  F1DB (tarihçe/model) · Jolpica (güncel sezon) · OpenF1 (canlı/geçici)    │
│  Open-Meteo (hava/saat dilimi) · Wikimedia Commons · 5 RSS + LLM zinciri  │
└──────────────┬───────────────────────────────────────────┬────────────────┘
               │ seed / çevrimdışı üretim                  │ QStash + Vercel cron
               ▼                                           ▼
┌───────────────────────────────────────────────────────────────────────────┐
│  YAZMA YOLU  (server-side, service_role — RLS bypass)                     │
│  sync-f1 · sync-news · sync-media · notify-sessions (watchdog)            │
│  lib/f1Ingest.ts · lib/pulse/buildStory.ts · lib/media/sync.ts            │
└──────────────────────────────┬────────────────────────────────────────────┘
                               ▼
┌───────────────────────────────────────────────────────────────────────────┐
│  SUPABASE (PostgreSQL: 12 tablo · Storage: media, replay) + UPSTASH REDIS │
│  RLS: public SELECT (seçili tablo/sütunlar) / service_role WRITE          │
└──────────────────────────────┬────────────────────────────────────────────┘
                               ▼ anon key (RLS) + depodaki data/
┌───────────────────────────────────────────────────────────────────────────┐
│  OKUMA & KOORDİNASYON KATMANI  (RSC & 3 açık API rotası)                  │
│  lib/data/* · lib/live/* · lib/replay/* · lib/health/* · lib/insights/*   │
│  /api/f1-season · /api/live-timing · /api/media                           │
└──────────────────────────────┬────────────────────────────────────────────┘
                               ▼
┌───────────────────────────────────────────────────────────────────────────┐
│  app/[locale]/**/page.tsx  (EN önek yok · TR /tr/...)                     │
└───────────────────────────────────────────────────────────────────────────┘
```

İki katı ayrılmış Supabase istemcisi ([`lib/supabase.ts`](../../lib/supabase.ts)):

- **`getSupabaseClient()`** — `anon` anahtarı. RSC ve okuma yolları için. RLS'e tabidir; asla yazmaz.
- **`getSupabaseAdmin()`** — `service_role` anahtarı. Yalnızca sunucu tarafında (cron/seed). RLS'i bypass eder; anahtar yoksa fırlatır, `anon` anahtarına sessiz geçiş yapmaz.

---

## 3. Veri Tabanı ve Depolama (Supabase)

Migrasyonlar: [`supabase/migrations/`](../../supabase/migrations/) altında **13** SQL migrasyon dosyası, **12** PostgreSQL tablosu ve **2** açık Supabase Storage kovası (`media`, `replay`). TypeScript şeması [`types/database.ts`](../../types/database.ts) ile eşzamanlıdır.

### 3.1 Tablolar ve Storage Kovaları

| Tablo / Kova | Amaç | PK / Önemli alanlar |
|---|---|---|
| **`f1_snapshots`** | Ergast/MRData biçimli F1 anlık görüntüleri ve yarış olayları | `(season, round, type)` unique + `round IS NULL` kısmi unique index; `source`, `fetched_at` |
| **`stories`** | Editöryel antoloji hikâyeleri | `slug` unique, `content jsonb`, `published`, `sort_order` |
| **`radio_moments`** | Tarihsel telsiz kayıtları | `slug` unique, `audio_url`, `driver`, `year`, `round`, `published` |
| **`circuits`** | Pist editöryel bilgisi ve koordinat/saat dilimi verisi | `id` (`circuitId`, text PK), `data jsonb` |
| **`circuit_weather`** | Yalnız güncel/sıradaki yarış pisti için ileriye dönük Open-Meteo tahmini | `(season, round)` unique, `circuit_id`, `data jsonb`, `fetched_at` |
| **`news_stories`** | Kümelenmiş, olgu korumalı EN/TR haber özetleri (7 gün saklama) | `id` text PK, `sources jsonb`, `fingerprint`, `rewritten`, `published_at` |
| **`news_cache`** | Eski ham haber tablosu (`lib/data/news.ts` yedek okuyucusu; `sync-news` 7 gün üstünü temizler) | `url` unique, `tags text[]`, `title_tr`, `description_tr`, `published_at` |
| **`race_stories`** | Biten yarışların olgu, kilometre taşı ve EN/TR anlatıları | `(season, round, session)` PK, `facts_hash`, `status`, `source_final` |
| **`media_assets`** | Lisans kontrolünden geçmiş pilot/takım/araç/pist görsel kayıtları | `(entity_type, entity_key)` unique, `aliases text[]` (GIN), `variants jsonb`, `attribution` |
| **`media_sync_state`** | Medya keşif ve sürüm durumu (yalnız `service_role`) | `key` text PK, `value jsonb` |
| **`push_subscriptions`** | Eski mobil bildirim abonelik tablosu (mobil uygulama askıya alındığı için aktif yazıcı yok) | `id` uuid PK, `token` unique |
| **`notified_sessions`** | Eski seans bildirim tekilleştirme tablosu (aktif yazıcı yok) | `(season, round, session_type)` unique |
| **Bucket: `media`** | `sync-media` tarafından yeniden kodlanan WebP görsel türevleri | Public okuma, maks 3 MB, `image/webp` |
| **Bucket: `replay`** | Deterministik yarış tekrar paketleri (`index.json`, `manifest.json`, `timing/bundle.json`, `motion-NN.bin`) | Public okuma, maks 5 MB, `application/json`, `application/octet-stream` |

### 3.2 `f1_snapshots` — kanonik şema ve yazma sırası

```
type ∈ { calendar, standings_drivers, standings_constructors,
         results, qualifying, sprint, circuit,
         pitstops, race_control, lap_positions }   -- CHECK ile dondurulmuş (10 tür)
source ∈ { f1db, jolpica, openf1 }                 -- provenance CHECK
```

- **Round-NULL yazma sırası ([`lib/f1Ingest.ts`](../../lib/f1Ingest.ts)):** PostgreSQL `UNIQUE(season, round, type)` kısıtı her NULL değerini ayrı sayar; kısmi unique index `idx_f1_snapshots_season_type_no_round` (`WHERE round IS NULL`, migrasyon `20260606000001`) tekilliği zorlar. Yazma katmanı `round === null` satırları için eski TOCTOU yarışı üreten update-first yerine atomik **INSERT-first** uygular; Postgres `23505` unique ihlali yakalanırsa **UPDATE** yapar.
- **Okuma katmanı** olası eski satırlara karşı `order('fetched_at', { ascending: false }).limit(1)` ile en güncel kaydı seçer.

### 3.3 RLS & yetkiler

- Tüm tablolarda RLS açıktır ve `GRANT`/`REVOKE` izinleri açıkça tanımlanır.
- Public `SELECT`: `stories` ve `radio_moments` yalnız `published = true`; `media_assets` yalnız `status = 'resolved' and review <> 'rejected'` ve sütun bazlı grant (iç hata/zamanlama sütunları `anon`'a kapalı); `media_sync_state` yalnız `service_role`; `f1_snapshots`, `circuits`, `circuit_weather`, `news_stories`, `news_cache`, `race_stories` genel okuma.
- Yazma (`insert`/`update`/`delete`) yalnızca `service_role` rolüne verilir.

---

## 4. Veri & API Kaynakları

Her kaynak kendi görev alanıyla sınırlıdır:

### 4.1 F1DB — tarihsel veri ve model girdisi
[`lib/f1/sources/f1db.ts`](../../lib/f1/sources/f1db.ts)
- GitHub Release (`f1db-json-single.zip`) bellekte indirilir, `fflate` ile açılır — diske yazılmaz.
- 1950'den itibaren tarihsel sezonlar buradan Ergast/MRData biçimine dönüştürülüp `f1_snapshots`'a yazılır (`npm run seed:f1db`, [`scripts/seed-f1-history.ts`](../../scripts/seed-f1-history.ts)). Ayrıca depodaki tarihçe dizini (`scripts/build-f1-history-index.ts`) ve pilot/araç karma modeli (`scripts/build-driver-car-model.ts`) F1DB'den üretilir.

### 4.2 Jolpica (Ergast) — güncel sezon resmî verisi
[`lib/f1/sources/jolpica.ts`](../../lib/f1/sources/jolpica.ts) · taban `https://api.jolpi.ca/ergast/f1`
- Yalnızca güncel sezon (`sync-f1`) ve okuma katmanının 3. kademe son-çare proxy'si için kullanılır; tarihsel sezonlarda çağrılmaz.
- Örnek başı oran sınırı: 1200 ms taban (~0,8 istek/sn), **`MAX_RETRIES = 3`** üstel geri çekilme + rastgele jitter, 10 sn zaman aşımı, 429/5xx tekrar denemesi, 404 → boş MRData. Her deneme `observe('jolpica', ...)` ile ölçülür.

### 4.3 OpenF1 — canlı zamanlama, geçici sonuçlar ve yarış olayları
[`lib/f1/sources/openf1.ts`](../../lib/f1/sources/openf1.ts) · taban `https://api.openf1.org/v1`
- **İsteğe bağlı kimlik doğrulama:** Sunucu tarafında `OPENF1_USERNAME` ve `OPENF1_PASSWORD` tanımlıysa `POST https://api.openf1.org/token` üzerinden Bearer belirteci alınır, bellekte tutulur, süresinden 5 dk önce yenilenir ve 401 yanıtında bir kez yenilenir. Kimlik bilgisi yoksa canlı seans sırasında OpenF1'in döndüğü 401 yanıtı `OpenF1RestrictedError` olarak yakalanır.
- 350 ms istekler arası taban (~2,86 istek/sn), 10 sn normal / 4 sn canlı zaman aşımı.
- Kullanıldığı yerler: `/api/live-timing` canlı motoru (`lib/live/`), seans sonrası geçici sonuç/puan/sıralama/sprint yazımı ([`lib/f1/provisionalSync.ts`](../../lib/f1/provisionalSync.ts)) ve yarış kontrolü ile tur bazlı sıralama (`race_control`, `lap_positions` — [`lib/f1/raceEventsSync.ts`](../../lib/f1/raceEventsSync.ts)).

### 4.4 Open-Meteo — pist hava tahmini ve saat dilimi
[`lib/data/circuits.ts`](../../lib/data/circuits.ts)
- Anahtarsız çağrılır; yalnızca `sync-f1` sırasında sıradaki yarışın pisti için `circuit_weather` tablosunu günceller (biten yarışların satırları silinir) ve koordinattan IANA saat dilimi çözer. Sayfalar Open-Meteo'yu doğrudan çağırmaz.

### 4.5 Wikimedia Commons — lisanslı medya hattı
[`lib/media/sync.ts`](../../lib/media/sync.ts), [`lib/media/license.ts`](../../lib/media/license.ts), [`lib/media/process.ts`](../../lib/media/process.ts)
- Yalnız CC BY, CC BY-SA, CC0 ve Kamu Malı lisansları beyaz listeden geçer (`classifyLicense`); NC, ND, GFDL, fair use veya eksik lisans reddedilir.
- İndirme yalnızca `upload.wikimedia.org` ve `thumb.wikimedia.org` alanlarıyla sınırlıdır (12 MB ve 60 MP sınırı, yönlendirme başına alan kontrolü). `sharp` ile WebP türevlerine dönüştürülüp `media` kovasına yüklenir ve atıf bilgisiyle `media_assets` tablosuna yazılır.

### 4.6 RSS ve yapay zekâ özetleme — haber ve yarış hikâyesi
[`lib/news/aggregate.ts`](../../lib/news/aggregate.ts), [`lib/news/cluster.ts`](../../lib/news/cluster.ts), [`lib/news/rewrite.ts`](../../lib/news/rewrite.ts), [`lib/news/factGuard.ts`](../../lib/news/factGuard.ts), [`lib/news/stories.ts`](../../lib/news/stories.ts)
- 5 RSS kaynağı (The Race, Autosport, Motorsport.com, BBC Sport F1, RaceFans) `htmlparser2` ile ayrıştırılır (`jsdom` yalnız testlerde kullanılır).
- Geçişsiz (non-transitive) tohum tabanlı kümeleme (`lib/news/cluster.ts`) ile aynı olaydaki haberler birleştirilir; kapak adayları `safeFetch` ile yoklanır.
- LLM zinciri sırası: **Vertex AI** (`VERTEX_API_KEY`, Redis üzerinde günde 16 çağrı sınırı, Redis yoksa kapalı başarısız) → **Gemini** ücretsiz katman (`GEMINI_API_KEY`) → **Groq** (`GROQ_API_KEY`). Aynı zincir yarış anlatıcısı ([`lib/pulse/narrate.ts`](../../lib/pulse/narrate.ts)) tarafından da kullanılır.
- Her yeniden yazım 7 kelimelik kopya kontrolünden ve [`lib/news/factGuard.ts`](../../lib/news/factGuard.ts) doğrulamasından geçer; sonuçlar `news_stories` tablosuna yazılır (7 gün saklama).

---

## 5. Backend — API Rotaları ve Zamanlayıcı

`app/api/` altında **7** route handler (`runtime = 'nodejs'`, `dynamic = 'force-dynamic'`) ve ek olarak kök düzeyinde RSS beslemesi ([`app/feed.xml/route.ts`](../../app/feed.xml/route.ts)) bulunur.

### 5.1 Zamanlayıcı ve Cron Rotaları (4 rota)

Birincil zamanlayıcı **Upstash QStash**'tır ([`lib/cron/qstashSchedules.ts`](../../lib/cron/qstashSchedules.ts)); [`vercel.json`](../../vercel.json) iki günlük yedek cron taşır (`sync-news` `0 6 * * *` ve `sync-f1?scope=season` `0 7 * * *`). `.github/workflows/` altındaki cron dosyaları yalnızca elle tetiklenen `workflow_dispatch` işleridir.

| Rota | QStash zamanlaması (UTC) | Kaynak → Hedef | `maxDuration` |
|---|---|---|---|
| `GET/POST /api/cron/sync-f1` | `*/30 * * * *` (`apex-sync-f1`) | Jolpica + Open-Meteo + OpenF1 → `f1_snapshots`, `circuits`, `circuit_weather` + yanıt sonrası `buildRaceStory` → `race_stories` | 300 s |
| `GET/POST /api/cron/sync-news` | `11 */3 * * *` (`apex-sync-news`) | 5 RSS + LLM zinciri → `news_stories` (7 gün saklama, eski `news_cache` temizliği) | 300 s |
| `GET/POST /api/cron/sync-media` | `41 */6 * * *` (`apex-sync-media`) | Wikimedia Commons → `media` kovası + `media_assets` (artımlı, 240 s bütçe) | 300 s |
| `GET/POST /api/cron/notify-sessions` | `*/30 * * * *` (`apex-notify-sessions`) | Yarış sonrası watchdog ([`lib/watch/raceStory.ts`](../../lib/watch/raceStory.ts)): eksik `race_stories` satırlarını saatte en fazla 1 kez yeniden dener | 60 s |

- **Yetkilendirme ([`lib/cronAuth.ts`](../../lib/cronAuth.ts)):** Kapalı başarısız (fail-closed) iki yöntem: `Authorization: Bearer <CRON_SECRET | CRON_SECRET_KEY>` (constant-time `timingSafeEqual`) veya QStash `Upstash-Signature` HS256 JWT doğrulaması (`QSTASH_CURRENT_SIGNING_KEY` / `QSTASH_NEXT_SIGNING_KEY`, yol eşleşmesi ve gövde SHA-256 kontrolüyle).
- **Kilit ve kayıt:** `isCronTriggerAllowed` Upstash Redis `SET NX EX` ile (yoksa bellek içi tabanla) 60 sn tetikleme kilidi uygular. Her yetkili çalışma [`lib/cron/runRecord.ts`](../../lib/cron/runRecord.ts) (`withCronRun`) içine sarılır; sonuç ve kaynak ölçümleri yanıt sonrası `after()` içinde Redis'e yazılır.
- **Yarış hikâyesi compare-and-swap ([`lib/pulse/buildStory.ts`](../../lib/pulse/buildStory.ts)):** `facts` kanonik JSON'unun SHA-256 özeti (`facts_hash`) üzerinden koşullu `UPDATE` yapılır; eşzamanlı bir geçici yazım kesinleşmiş (`source_final = true`) bir satırı ezemez.

### 5.2 Açık okuma API rotaları (3 rota)

| Rota | İşlev |
|---|---|
| `GET /api/f1-season?path=…` | SSRF-sertleştirilmiş Jolpica proxy ve snapshot yedeği. Host sabit, `path` beyaz liste regex'iyle ([`lib/validation/api.ts`](../../lib/validation/api.ts)) doğrulanır. Önce `f1_snapshots` okunur; gerekirse Jolpica çağrılır; upstream hata/zaman aşımında bayat snapshot döner (`X-Data-Source: snapshot \| jolpica \| snapshot-stale`). 60 istek/dk oran sınırlaması. |
| `GET /api/live-timing` | Parametresiz çağrıda [`lib/live/engine.ts`](../../lib/live/engine.ts) üzerinden canlı OpenF1 zamanlamasını (30 istek/dk, `s-maxage=4, stale-while-revalidate=10`); `?pack=<id>&t=<n>` ile deterministik tekrar karesini; `?pack=<id>&chunk=<n>` ile ikili `APXM` hareket parçasını (240 istek/dk, `immutable`) döner. |
| `GET /api/media?type=…&keys=…` | Yalnızca kendi `media_assets` tablomuzdan toplu görsel sorgusu (asla URL almaz, dış ağa çıkmaz). Her anahtar için `image` (türevler + atıf) veya `placeholder` döner. 120 istek/dk oran sınırlaması. |

---

## 6. Okuma Katmanı — 3 Kademeli Fallback, SWR & Performans

[`lib/data/f1.ts`](../../lib/data/f1.ts) tüm F1 okumaları için:

```
1. Supabase f1_snapshots              (Kademe 1 — tek doğruluk kaynağı)
2. Derleme zamanı statik JSON         (Kademe 2 — public/data/f1/... mevcutsa)
3. /api/f1-season (Jolpica proxy)     (Kademe 3 — son çare, YALNIZCA güncel sezon)
```

- **Stale-while-revalidate ([`lib/data/snapshotRefresh.ts`](../../lib/data/snapshotRefresh.ts)):** Güncel sezon satırları takvim-farkındalıklı bayatlık kontrolünden ([`lib/f1/snapshotStaleness.ts`](../../lib/f1/snapshotStaleness.ts)) geçer. Satır bayat ama 3 günden (`MAX_SERVE_STALE_MS`) yeniyse ziyaretçiye hemen servis edilir ve Next.js `after()` içinde arka planda yenilenir. Yalnızca 3 günü aşan ya da içerik doğrulamasından geçmeyen satırlar canlı proxy'ye düşer.
- **Kademe gözlemi:** Kademe 2 veya 3'e düşüldüğünde [`lib/observe/tier.ts`](../../lib/observe/tier.ts) (`scheduleReadTier`) yanıt sonrası `after()` ile atomik Lua `EVAL` çalıştırarak Redis günlük/saatlik yedek sayaçlarını artırır (Kademe 1 yazmaz).
- **Toplu sorgu ve OOM koruması:** `fetchAllRoundResults` tamamlanan turları tek `.in('round', finishedRounds)` sorgusuyla çeker; `getOnThisDay` Postgres JSON filtresi (`data->MRData->RaceTable->Races->0->>date LIKE '%-MM-DD'`) ve `.limit(80)` ile bellek sınırını korur.
- **Diğer okuyucular:** [`lib/data/news.ts`](../../lib/data/news.ts) (`news_stories` → `news_cache` → boş liste), [`lib/data/stories.ts`](../../lib/data/stories.ts) (`stories` → `data/stories/content.ts`), [`lib/data/circuits.ts`](../../lib/data/circuits.ts), [`lib/data/raceStories.ts`](../../lib/data/raceStories.ts), [`lib/media/read.ts`](../../lib/media/read.ts) (hata hâlinde yer tutucu), [`lib/history/store.ts`](../../lib/history/store.ts) (depodaki F1DB tarihçe dizini).

---

## 7. Gözlemlenebilirlik, Canlı/Tekrar ve Analiz Modülleri

### 7.1 Gözlem ve Sistem Sağlığı (`lib/observe/`, `lib/health/`, `lib/watch/`)
- **[`lib/observe/upstream.ts`](../../lib/observe/upstream.ts):** `AsyncLocalStorage` üzerinden her cron koşusundaki dış çağrıları (`jolpica`, `openf1`, `f1db`, `open-meteo`, `rss`, `llm`, `wikimedia`) bellekte toplar, koşu sonunda tek Redis pipeline'ında (kaynak başına 3 komut) p50/p95/max gecikme ve sonuç sayacı olarak yazar.
- **[`lib/observe/tier.ts`](../../lib/observe/tier.ts) ve [`lib/cron/runRecord.ts`](../../lib/cron/runRecord.ts):** Kademe 2/3 yedek sayaçları ile cron koşu kayıtlarını tek atomik Lua `EVAL` ile TTL'li olarak saklar.
- **[`lib/health/checks.ts`](../../lib/health/checks.ts) ve [`lib/health/report.ts`](../../lib/health/report.ts):** 6 sistem kontrolünü (`f1`, `news`, `media`, `db`, `story`, `replay`), 30 günlük cron geçmişini, kaynak gecikmelerini, 24 saat/30 gün yedek sayaçlarını, anlık görüntü tazeliğini ve canlı/tekrar modunu tek Redis pipeline + tek DB sorgusuyla toplar; çıktı sıkı Zod beyaz listesinden (`SystemReportSchema`) geçer, eksik veri için asla sıfır uydurmaz ve `/system` sayfasını besler.
- **[`lib/watch/raceStory.ts`](../../lib/watch/raceStory.ts) ve [`lib/watch/replay.ts`](../../lib/watch/replay.ts):** Biten yarışlarda eksik `race_stories` satırlarını ve geciken tekrar paketlerini (+12 sa `late`, +48 sa `down`) izler.

### 7.2 Canlı Zamanlama ve Deterministik Tekrar (`lib/live/`, `lib/replay/`)
- **[`lib/live/engine.ts`](../../lib/live/engine.ts), [`cadence.ts`](../../lib/live/cadence.ts), [`store.ts`](../../lib/live/store.ts):** Süreç içi birleştirme + 2 sn L1 bellek + Redis L2 (`apex:live:state:v2`, `apex:live:lock` `SET NX PX 3500`) single-flight kilidi; 7 grup için kademeli periyotlar, 429 geri çekilme, 54/60 istek/dk yumuşak/sert bütçe tavanları ve satır bazlı Zod doğrulaması.
- **[`lib/replay/mode.ts`](../../lib/replay/mode.ts), [`stateAt.ts`](../../lib/replay/stateAt.ts), [`motionCodec.ts`](../../lib/replay/motionCodec.ts), [`store.ts`](../../lib/replay/store.ts), [`builtinFixture.ts`](../../lib/replay/builtinFixture.ts), [`client/raceStore.ts`](../../lib/replay/client/raceStore.ts):** Canlı seans veya kimlik bilgisi yokken `/live` otomatik olarak deterministik tekrar moduna geçer. 4 sn zamanlama kareleri LRU önbellekli `replayStateAt(pack, t)` ile hesaplanır; 2 Hz araç hareketleri 16-bit paketli `APXM` ikili parçaları hâlinde tarayıcıdaki harici `RaceStore`'a aktarılır (`useSyncExternalStore` + `requestAnimationFrame`).

### 7.3 Pilot / Araç Karma Modeli (`lib/insights/`)
- **[`lib/insights/model.ts`](../../lib/insights/model.ts), [`archive.ts`](../../lib/insights/archive.ts), [`validation.ts`](../../lib/insights/validation.ts), [`probability.ts`](../../lib/insights/probability.ts), [`schema.ts`](../../lib/insights/schema.ts), [`load.ts`](../../lib/insights/load.ts):** Sınıflandırılmış yarış sonuçlarını Blom normal skorlarına çevirir, araç anahtarını `sezon + üretici + katılımcı` olarak kurar, seyrek LDL^T **Henderson karma model denklemleri / REML ile BLUP** çözer (Takahashi seçili tersi, projeksiyonlu BFGS, parametrik bootstrap, Cholesky Monte Carlo ve 2000+ ileri zincirli doğrulama). [`scripts/build-driver-car-model.ts`](../../scripts/build-driver-car-model.ts) çıktıyı [`data/insights/driver-car.json`](../../data/insights/driver-car.json) dosyasına yazar; `/insights` (`force-static`) buradan okur.

---

## 8. Frontend Rotaları

App Router (`app/[locale]/**/page.tsx`), `next-intl` ile EN (önek yok) ve TR (`/tr/...`) olarak sunulur:

| Rota | Sayfa |
|---|---|
| `/` | Ana sayfa (Bento dashboard) |
| `/live` · `/live/[year]/[round]` | Canlı Yarış / Deterministik Tekrar merkezi |
| `/system` | Herkese açık sistem sağlığı ve gözlemlenebilirlik görünümü |
| `/insights` | Pilot vs. araç karma model analizi (statik) |
| `/season` · `/season/[year]` · `/season/[year]/round/[n]` | Sezon arşivi ve yarış detayı |
| `/grid` · `/grid/season/[year]` | Pilot ve takım gridi (`?season=YYYY` → [`proxy.ts`](../../proxy.ts) ile önbelleklenebilir yola yazılır) |
| `/drivers` · `/drivers/[driverId]` (+ `season/[year]`) | Pilot listesi ve profili |
| `/teams` · `/teams/[constructorId]` (+ `season/[year]`) | Takım listesi ve profili |
| `/circuits` · `/circuits/[id]` | Pist listesi ve detay/telemetri sayfası |
| `/news` · `/news/[id]` | Haber akışı ve haber detayı |
| `/anthology` · `/anthology/[slug]` | Tarihsel antoloji hikâyeleri |
| `/machinery` · `/machinery/[id]` | İkonik F1 araç dosyaları |
| `/tech-glossary` | Teknik terimler, lastik pencereleri ve puan/kural dönemleri |
| `/about` · `/media-sources` | Bağımsızlık/gizlilik bildirimi ve medya lisans kayıtları |

Kalıcı yönlendirmeler ([`next.config.ts`](../../next.config.ts), [`lib/legal/redirects.ts`](../../lib/legal/redirects.ts)): `/radio` → `/anthology`; `/disclaimer`, `/terms` → `/about`; `/privacy` → `/about#privacy`; `/dmca` → `/about#contact` (EN ve `/tr`).

---

## 9. Güvenlik & Operasyon

- **CSP ve güvenlik başlıkları ([`lib/security/csp.ts`](../../lib/security/csp.ts), [`next.config.ts`](../../next.config.ts)):** `connect-src` yalnızca `'self'`, `data:`, `https://*.supabase.co`, Sentry ve Vercel Insights/Analytics alanlarına izin verir — tarayıcı hiçbir dış F1 API'sine doğrudan bağlanmaz. HSTS, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy`, `poweredByHeader: false` ve preview deploy'larda `X-Robots-Tag: noindex`.
- **SSRF koruması:** `/api/f1-season` sabit host + beyaz liste regex'i kullanır; RSS kapak yoklamaları [`lib/security/safeFetch.ts`](../../lib/security/safeFetch.ts) (özel IPv4/IPv6 engeli, DNS-rebinding'e karşı sabitlenmiş IP bağlantısı, yönlendirme sınırı ve köken değişiminde hassas başlık temizliği) üzerinden geçer.
- **Ortam doğrulaması ([`lib/env.ts`](../../lib/env.ts)):** `next.config.ts` açılışta Zod şemasıyla zorunlu değişkenleri doğrular; üretimde `SUPABASE_SERVICE_ROLE_KEY` ve en az bir cron doğrulama yöntemi zorunludur.
- **Oran sınırlama ([`lib/rateLimit.ts`](../../lib/rateLimit.ts)):** Upstash Redis sliding-window; yapılandırılmamışsa örnek içi bellek yedeği.
- **Bundle:** `outputFileTracingExcludes` ile `./public/**/*` ve `./.next/cache/**/*` sunucusuz paketlerden hariç tutulur.

### Temel ortam değişkenleri (tam liste: [`.env.example`](../../.env.example))
| Değişken | Kullanım |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase istemci/RSC okuma (zorunlu) |
| `SUPABASE_SERVICE_ROLE_KEY` | Sunucu tarafı yazma — cron/seed (üretimde zorunlu) |
| `CRON_SECRET` / `CRON_SECRET_KEY`, `QSTASH_CURRENT_SIGNING_KEY` / `QSTASH_NEXT_SIGNING_KEY` | Cron yetkilendirmesi (üretimde en az bir yöntem zorunlu) |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Canlı kilit/durum, oran sınırlama, cron kilidi, gözlemlenebilirlik, Vertex tavanı (isteğe bağlı) |
| `VERTEX_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY` | Haber/yarış anlatısı LLM zinciri (isteğe bağlı) |
| `OPENF1_USERNAME`, `OPENF1_PASSWORD`, `LIVE_REPLAY` | Canlı OpenF1 erişimi ve tekrar anahtarı (isteğe bağlı) |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN` | Sentry hata izleme ve source-map yükleme (isteğe bağlı) |

---

## 10. Scriptler

[`scripts/`](../../scripts/) altındaki başlıca araçlar:

| Script | Komut | İş |
|---|---|---|
| `seed-f1-history.ts` | `npm run seed:f1db` | F1DB → `f1_snapshots` tarihsel backfill |
| `seed-stories.ts` | `npm run seed:stories` | Editöryel antoloji hikâyelerini seed etme |
| `qstash-sync.ts` | `npm run qstash:sync` | `lib/cron/qstashSchedules.ts` zamanlamalarını Upstash QStash'e uygulama |
| `story-image-audit.ts` | `npm run stories:credits` | Antoloji görsel lisans kayıt denetimi |
| `build-driver-car-model.ts` | `npx tsx scripts/build-driver-car-model.ts` | F1DB'den `data/insights/driver-car.json` karma model üretimi |
| `build-f1-history-index.ts` | `npx tsx scripts/build-f1-history-index.ts` | Depodaki `data/history/` dizinlerini üretme |
| `build-replay-pack.ts` | `npx tsx scripts/build-replay-pack.ts` | OpenF1 yarış verisinden `replay` kovasına tekrar paketi derleme |
| `media-sync.ts` | `npx tsx scripts/media-sync.ts` | Yerel/manuel medya eşitleme koşusu |
| `dedupe-f1-snapshots.ts` | `npx tsx scripts/dedupe-f1-snapshots.ts` | Round-NULL mükerrer kayıt temizliği |
| `sync-f1-scheduled.ts` | `npx tsx scripts/sync-f1-scheduled.ts` | Takvim pencereli F1 sync tetikleyici (manuel workflow) |
| `capture-screenshots.ts` | `npm run screenshots` | Playwright görsel yakalama aracı |

---

## 11. Önemli Mimari Kararlar (özet)

1. **Tek tablo F1 modeli (`f1_snapshots`)** — `round IS NULL` kısmi unique index + atomik INSERT-first, 10 kanonik `type` CHECK kısıtı.
2. **Kaynak ayrımı** — F1DB=tarihçe/model, Jolpica=güncel sezon, OpenF1=canlı/geçici/olay, Open-Meteo=hava, Wikimedia=lisanslı görsel, RSS+LLM=haber.
3. **Sıkı istemci ayrımı** — `anon`=RLS okuma, `service_role`=yazma; `anon` fallback yasak; tarayıcıdan dış API çağrısı yok.
4. **3 kademeli okuma + SWR + gözlem** — DB → statik → canlı proxy; `after()` ile arka plan yenileme ve Kademe 2/3 sayacı; `/system` üzerinde şeffaf durum.
5. **Canlı bütçe + deterministik tekrar** — 54/60 istek/dk tavanlı single-flight canlı motor; seans yokken `APXM` ikili hareket kodekli deterministik tekrar.
6. **Doğrulama kapıları** — haber/hikâye olgu koruması ve compare-and-swap; görsellerde `safeFetch` ve lisans beyaz listesi.
