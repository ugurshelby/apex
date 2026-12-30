/**
 * F1 news RSS aggregation.
 *
 * Feed fetching and filtering for the sync-news cron (`fetchRawNews`); the story
 * pipeline (lib/news/stories.ts) clusters the raw items and probes their images.
 *
 * Features preserved from the old route:
 *  - Per-source AbortController timeout.
 *  - F1 keyword filter + non-F1 keyword exclusion.
 *  - Canonical URL deduplication (strips UTM / hash).
 *  - Jaccard title-similarity clustering (threshold 0.65).
 *  - Sorted newest-first.
 *  - Small XML/HTML parser (htmlparser2), no browser DOM.
 */

import { DomUtils, Parser, parseDocument } from 'htmlparser2';
import { mediaUserAgent } from '@/lib/media/http';
import { observe, type UpstreamOutcome } from '@/lib/observe/upstream';
import { safeFetch } from '@/lib/security/safeFetch';

// ── Types ──────────────────────────────────────────────────────────────────

export interface RawNewsItem {
  title: string;
  summary: string;
  url: string;
  canonicalUrl: string;
  sourceName: string;
  image: string;
  publishedTs: number;
  publishedISO: string;
}

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  url: string;
  sourceName: string;
  sources: string[];
  image: string;
  publishedAt: string;
  publishedTs: number;
  dateLabel: string;
}

// ── Sources ────────────────────────────────────────────────────────────────

export const NEWS_SOURCES = [
  {
    name: 'The Race',
    rssUrl: 'https://www.the-race.com/feed/',
    baseUrl: 'https://www.the-race.com',
  },
  {
    name: 'Autosport',
    rssUrl: 'https://www.autosport.com/rss/f1/news/',
    baseUrl: 'https://www.autosport.com',
  },
  {
    name: 'Motorsport.com',
    rssUrl: 'https://www.motorsport.com/rss/f1/news/',
    baseUrl: 'https://www.motorsport.com',
  },
  {
    name: 'BBC Sport F1',
    rssUrl: 'https://feeds.bbci.co.uk/sport/formula1/rss.xml',
    baseUrl: 'https://www.bbc.co.uk',
  },
  {
    name: 'RaceFans',
    rssUrl: 'https://www.racefans.net/feed/',
    baseUrl: 'https://www.racefans.net',
  },
] as const;

// ── F1 keyword sets ────────────────────────────────────────────────────────

const F1_KEYWORDS = [
  'f1', 'formula 1', 'formula one', 'formula1', 'formula-1',
  'grand prix', ' gp ', 'fia',
  'ferrari', 'mercedes', 'red bull', 'mclaren', 'alpine', 'aston martin',
  'williams', 'haas', 'alphatauri', 'sauber', 'kick sauber', 'racing bulls',
  'hamilton', 'verstappen', 'leclerc', 'sainz', 'norris', 'piastri',
  'russell', 'alonso', 'stroll', 'ocon', 'gasly', 'albon',
  'bottas', 'zhou', 'tsunoda', 'hulkenberg', 'magnussen',
  'bearman', 'lawson', 'doohan', 'antonelli', 'colapinto',
  'lindblad', 'bortoleto', 'cadillac', 'audi',
  'monaco', 'monza', 'silverstone', 'spa-francorchamps', 'suzuka', 'interlagos',
  'bahrain', 'jeddah', 'melbourne', 'imola', 'barcelona', 'montreal',
  'red bull ring', 'hungaroring', 'zandvoort', 'marina bay', 'yas marina',
  'qualifying', 'pole position', 'podium', 'constructors championship',
  'drivers championship', 'drs', 'safety car',
];

const NON_F1_KEYWORDS = [
  'motogp', 'moto gp', 'moto2', 'moto3', 'motoe',
  'wrc', 'world rally', 'rally championship',
  'wec', 'world endurance', 'le mans', '24 hours of',
  'indycar', 'indy car', 'indy 500',
  'nascar',
  'formula e', 'formula-e',
  'formula 2', ' f2 ', 'f2 championship',
  'super gt', 'dtm', 'gt3 ', 'gt4 ',
  'superbike', 'worldsbk', 'wsbk',
  'motocross', 'mxgp', 'supercross',
  'dakar', 'rally raid',
  'v8 supercars', 'supercars championship',
  'btcc', 'british touring car', 'wtcr',
];

// ── XML (RSS) and HTML (image extraction) lookups ─────────────────────────
//
// htmlparser2 instead of jsdom: jsdom 27 loads ES modules with require(), which
// Vercel's functions refuse, so every sync-news run failed there.

type ParentNode = ReturnType<typeof parseDocument>;
type Element = NonNullable<ReturnType<typeof DomUtils.findOne>>;

const localName = (el: Element): string => el.name.slice(el.name.indexOf(':') + 1);

/** First descendant with this local name, whatever its prefix (`date` finds `dc:date`). */
function first(parent: ParentNode | Element, name: string): Element | null {
  return DomUtils.findOne((el) => localName(el) === name, parent.children, true);
}

/** First descendant with this exact prefixed name, such as `media:content`. */
function firstPrefixed(parent: Element, name: string): Element | null {
  return DomUtils.findOne((el) => el.name === name, parent.children, true);
}

/**
 * True when every tag in the XML is closed. parseDocument repairs broken XML
 * without a word, which would turn half a feed into wrong stories.
 */
function isCompleteXml(xml: string): boolean {
  let tags = 0;
  let complete = xml.trimEnd().endsWith('>');
  const parser = new Parser(
    {
      onopentagname() {
        tags += 1;
      },
      onclosetag(_name, implied) {
        // Self-closing tags are reported as implied too; those end in "/>".
        if (implied && xml.charAt(parser.endIndex - 1) !== '/') complete = false;
      },
    },
    { xmlMode: true },
  );
  parser.end(xml);
  return complete && tags > 0;
}

const textOf = (el: Element | null): string => (el ? DomUtils.textContent(el) : '');

// ── Text utilities ────────────────────────────────────────────────────────

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(parseInt(n, 10)));
}

function sanitizeText(text: string | undefined | null, maxLen = 800): string {
  if (!text) return '';
  let out = String(text);
  out = out.replace(/<!\[CDATA\[/g, '').replace(/\]\]>/g, '');
  out = out.replace(/<[^>]+>/g, ' ');
  out = decodeEntities(out);
  out = out.replace(/javascript:/gi, '').replace(/on\w+\s*=/gi, '');
  out = out.replace(/\s+/g, ' ').trim();
  if (out.length > maxLen) out = out.slice(0, maxLen - 1) + '…';
  return out;
}

function parseDateToTs(d: string | undefined | null): number {
  if (!d) return 0;
  const s = String(d).trim().replace(/<!\[CDATA\[|\]\]>/g, '').trim();
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : 0;
}

function formatDateLabel(ts: number): string {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function canonicalize(url: string): string {
  try {
    const u = new URL(url);
    u.hash = '';
    const drop = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid'];
    drop.forEach((p) => u.searchParams.delete(p));
    let path = u.pathname.replace(/\/+$/, '');
    if (!path) path = '/';
    return `${u.protocol}//${u.host.toLowerCase()}${path}${u.search}`;
  } catch {
    return url;
  }
}

function absoluteUrl(src: string, baseUrl: string): string {
  if (!src) return '';
  const cleaned = src.trim().replace(/<!\[CDATA\[|\]\]>/g, '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) return cleaned;
  if (cleaned.startsWith('//')) return `https:${cleaned}`;
  try {
    const b = new URL(baseUrl);
    if (cleaned.startsWith('/')) return `${b.protocol}//${b.host}${cleaned}`;
    return `${b.protocol}//${b.host}/${cleaned}`;
  } catch {
    return '';
  }
}

function extractImageFromHtml(html: string, baseUrl: string): string {
  if (!html) return '';
  try {
    const candidates = DomUtils.getElementsByTagName('img', parseDocument(html), true);
    for (const img of candidates) {
      const raw =
        img.attribs.src ||
        img.attribs['data-src'] ||
        img.attribs['data-lazy-src'];
      if (raw) {
        const abs = absoluteUrl(raw.split('?')[0], baseUrl);
        if (abs && /\.(jpg|jpeg|png|gif|webp|avif)$/i.test(abs)) return abs;
        if (abs) return abs;
      }
    }
  } catch {
    /* ignore */
  }
  return '';
}

// ── F1 relevance filter ───────────────────────────────────────────────────

// RaceFans "On This Day: …" short pieces are retrospectives, not news.
const RETROSPECTIVE_TITLE = /^On This Day\b/i;

function isF1Related(item: { title: string; summary: string; url: string }): boolean {
  if (RETROSPECTIVE_TITLE.test(item.title.trim())) return false;
  const url = item.url.toLowerCase();
  const haystack = ` ${item.title} ${item.summary} `.toLowerCase();
  for (const kw of NON_F1_KEYWORDS) {
    if (haystack.includes(kw)) return false;
  }
  if (url.includes('/f1/') || url.includes('/formula-1/') || url.includes('/formula1/')) return true;
  for (const kw of F1_KEYWORDS) {
    if (haystack.includes(kw)) return true;
  }
  return false;
}

// ── Stable ID ─────────────────────────────────────────────────────────────

export function stableId(input: string): string {
  let h = 5381;
  for (let i = 0; i < input.length; i++) {
    h = ((h << 5) + h) ^ input.charCodeAt(i);
  }
  return (h >>> 0).toString(36);
}

// ── Jaccard clustering ────────────────────────────────────────────────────

function tokenize(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 3),
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function clusterAndPickPrimary(items: RawNewsItem[]): NewsItem[] {
  const SIM_THRESHOLD = 0.65;
  const tokens = items.map((it) => tokenize(it.title));
  const claimed = new Array<boolean>(items.length).fill(false);
  const result: NewsItem[] = [];

  for (let i = 0; i < items.length; i++) {
    if (claimed[i]) continue;
    claimed[i] = true;
    const cluster: number[] = [i];
    for (let j = i + 1; j < items.length; j++) {
      if (claimed[j]) continue;
      if (jaccard(tokens[i], tokens[j]) >= SIM_THRESHOLD) {
        cluster.push(j);
        claimed[j] = true;
      }
    }

    const inCluster = cluster.map((idx) => items[idx]);
    const withImage = inCluster.filter((x) => x.image);
    const primary = (withImage.length > 0 ? withImage : inCluster).reduce((best, cur) =>
      cur.publishedTs > best.publishedTs ? cur : best,
    );
    const image = primary.image || inCluster.find((x) => x.image)?.image || '';
    const sources = Array.from(new Set(inCluster.map((x) => x.sourceName)));
    const ts = inCluster.reduce((m, x) => Math.max(m, x.publishedTs), 0);

    result.push({
      id: stableId(primary.canonicalUrl),
      title: primary.title,
      summary: primary.summary,
      url: primary.url,
      sourceName: primary.sourceName,
      sources,
      image,
      publishedAt: ts ? new Date(ts).toISOString() : '',
      publishedTs: ts,
      dateLabel: formatDateLabel(ts),
    });
  }

  return result;
}

// ── Image reachability ──────────────────────────────────────────────────────
// An RSS feed can publish an <enclosure>/<media:content> URL that 404s, times out, or resolves to a
// non-image response (an HTML paywall page, a deleted CDN asset). The sync-news story pipeline probes each
// candidate cover through probeImage below and keeps only real images.

const IMAGE_CHECK_TIMEOUT_MS = 2_000;

async function imageIsReachable(url: string, signal: AbortSignal): Promise<boolean> {
  const ctrl = new AbortController();
  const onParentAbort = () => ctrl.abort();
  signal.addEventListener('abort', onParentAbort);
  const timer = setTimeout(() => ctrl.abort(), IMAGE_CHECK_TIMEOUT_MS);
  let res: Response | undefined;
  try {
    const headers = { 'User-Agent': mediaUserAgent() };
    res = await safeFetch(url, { method: 'HEAD', signal: ctrl.signal, headers });
    if (res.status === 405 || res.status === 501) {
      // Some CDNs reject HEAD outright — retry with a ranged GET instead of
      // downloading the full asset.
      res = await safeFetch(url, {
        method: 'GET',
        signal: ctrl.signal,
        headers: { ...headers, Range: 'bytes=0-2048' },
      });
    }
    if (!res.ok && res.status !== 206) return false;
    const contentType = res.headers.get('content-type') || '';
    return contentType.startsWith('image/');
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', onParentAbort);
    // Only the headers matter; an unread body would keep the socket open.
    await res?.body?.cancel().catch(() => undefined);
  }
}

// ── RSS feed fetcher ──────────────────────────────────────────────────────

async function fetchRSSFeed(
  source: { name: string; rssUrl: string; baseUrl: string },
  signal: AbortSignal,
): Promise<RawNewsItem[]> {
  const startedAt = Date.now();
  // One warn line per failed feed: source, reason, HTTP status (null when there was no response).
  const fail = (
    reason: string,
    outcome: UpstreamOutcome,
    status: number | null = null,
  ): RawNewsItem[] => {
    observe('rss', Date.now() - startedAt, outcome);
    console.warn('[news] feed failed', { source: source.name, reason, status });
    return [];
  };
  try {
    const response = await fetch(source.rssUrl, {
      signal,
      headers: {
        'User-Agent': mediaUserAgent(),
        Accept: 'application/rss+xml, application/xml, text/xml, */*',
      },
    });
    if (!response.ok) return fail('http', 'http_error', response.status);

    const xml = await response.text();
    if (xml.trim().startsWith('<!DOCTYPE') || xml.trim().toLowerCase().startsWith('<html')) {
      return fail('html', 'invalid', response.status);
    }

    if (!isCompleteXml(xml)) return fail('parse', 'invalid', response.status);

    const doc = parseDocument(xml, { xmlMode: true });
    const items = DomUtils.findAll((el) => localName(el) === 'item', doc.children);
    const out: RawNewsItem[] = [];

    for (const it of items) {
      const title = sanitizeText(textOf(first(it, 'title')), 300);
      let link = textOf(first(it, 'link')).trim().replace(/<!\[CDATA\[|\]\]>/g, '').trim();
      const description = textOf(first(it, 'description'));
      const contentEncoded = textOf(firstPrefixed(it, 'content:encoded'));
      const pubDate = textOf(first(it, 'pubDate')) || textOf(first(it, 'date'));
      const guid = textOf(first(it, 'guid')).trim().replace(/<!\[CDATA\[|\]\]>/g, '').trim();

      if (!link && guid.startsWith('http')) link = guid;
      if (!link || !link.startsWith('http')) continue;
      if (!title) continue;

      let image = '';
      const enclosure = first(it, 'enclosure');
      const enclosureType = enclosure?.attribs.type || '';
      if (enclosure && (!enclosureType || enclosureType.startsWith('image'))) {
        image = absoluteUrl(enclosure.attribs.url || '', source.baseUrl);
      }
      if (!image) {
        const mediaContent = firstPrefixed(it, 'media:content');
        if (mediaContent) image = absoluteUrl(mediaContent.attribs.url || '', source.baseUrl);
      }
      if (!image) {
        const mediaThumb = firstPrefixed(it, 'media:thumbnail');
        if (mediaThumb) image = absoluteUrl(mediaThumb.attribs.url || '', source.baseUrl);
      }
      if (!image) image = extractImageFromHtml(contentEncoded || description, source.baseUrl);

      const ts = parseDateToTs(pubDate);

      out.push({
        title,
        summary: sanitizeText(description, 600),
        url: link,
        canonicalUrl: canonicalize(link),
        sourceName: source.name,
        image: image || '',
        publishedTs: ts,
        publishedISO: ts ? new Date(ts).toISOString() : '',
      });
    }
    observe('rss', Date.now() - startedAt, 'ok');
    return out;
  } catch {
    return fail(
      signal.aborted ? 'timeout' : 'network',
      signal.aborted ? 'timeout' : 'http_error',
      null,
    );
  }
}

// ── processFeeds (exported for tests) ────────────────────────────────────

/** Filter, dedupe, cluster raw items. Pure function — no I/O. */
export function processFeeds(rawItems: RawNewsItem[]): NewsItem[] {
  const f1Only = rawItems.filter((it) => isF1Related(it));
  const seen = new Map<string, RawNewsItem>();
  for (const it of f1Only) {
    const existing = seen.get(it.canonicalUrl);
    if (!existing || it.publishedTs > existing.publishedTs) {
      seen.set(it.canonicalUrl, it);
    }
  }
  const deduped = Array.from(seen.values());
  const clustered = clusterAndPickPrimary(deduped);
  return clustered.sort((a, b) => b.publishedTs - a.publishedTs);
}

// ── Feed fetch budget ──────────────────────────────────────────────────────

const PER_FEED_TIMEOUT_MS = 6_000;
const TOTAL_TIMEOUT_MS = 12_000;

// ── Raw feed access (story pipeline) ───────────────────────────────────────

/**
 * F1-filtered, canonical-URL-deduped articles from every source — NOT
 * clustered and NOT image-filtered. The sync-news story pipeline clusters
 * them itself (lib/news/cluster.ts) and picks the best reachable image per
 * story (lib/news/stories.ts).
 */
export async function fetchRawNews(): Promise<RawNewsItem[]> {
  const totalDeadline = Date.now() + TOTAL_TIMEOUT_MS;
  const settled = await Promise.allSettled(
    NEWS_SOURCES.map((source) => {
      const ctrl = new AbortController();
      const budget = Math.min(PER_FEED_TIMEOUT_MS, Math.max(1_000, totalDeadline - Date.now()));
      const timer = setTimeout(() => ctrl.abort(), budget);
      return fetchRSSFeed(source, ctrl.signal).finally(() => clearTimeout(timer));
    }),
  );
  const all: RawNewsItem[] = [];
  const counts = new Map<string, number>();
  settled.forEach((r, i) => {
    const items = r.status === 'fulfilled' ? r.value : [];
    all.push(...items);
    counts.set(NEWS_SOURCES.at(i)?.name ?? `source ${String(i)}`, items.length);
  });
  console.info('[news] feed counts', Object.fromEntries(counts));
  for (const [source, n] of counts) if (n === 0) console.warn('[news] feed empty', { source });
  const seen = new Map<string, RawNewsItem>();
  for (const it of all.filter((x) => isF1Related(x))) {
    const existing = seen.get(it.canonicalUrl);
    if (!existing || it.publishedTs > existing.publishedTs) seen.set(it.canonicalUrl, it);
  }
  return Array.from(seen.values());
}

/** Reachability check for one image URL (bounded, never throws). */
async function isImageReachable(url: string): Promise<boolean> {
  const ctrl = new AbortController();
  try {
    return await imageIsReachable(url, ctrl.signal);
  } catch {
    return false;
  }
}

/**
 * Probe an image: returns its size in bytes (Content-Length; 1 when the server
 * doesn't say) if it resolves to a real image, else null. Used to prefer the
 * highest-resolution reachable cover among a story's outlets.
 */
export async function probeImage(url: string): Promise<number | null> {
  try {
    const res = await safeFetch(url, {
      method: 'HEAD',
      signal: AbortSignal.timeout(IMAGE_CHECK_TIMEOUT_MS),
      headers: { 'User-Agent': mediaUserAgent() },
    });
    if (!res.ok || !(res.headers.get('content-type') || '').startsWith('image/')) {
      return (await isImageReachable(url)) ? 1 : null;
    }
    const len = Number(res.headers.get('content-length'));
    return Number.isFinite(len) && len > 0 ? len : 1;
  } catch {
    return null;
  }
}
