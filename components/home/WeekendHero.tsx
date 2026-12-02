import type { ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { displayUpper } from '@/lib/i18n/caps';
import { ApexImage } from '@/components/media/ApexImage';
import { MediaCredit } from '@/components/media/MediaCredit';
import type { MediaAttribution } from '@/lib/media/read';
import { weatherSummary } from '@/lib/i18n/labels';
import type { WeekendSessionChip } from '@/lib/f1Calendar';
import type { CircuitWeather } from '@/lib/data/circuits';
import { Countdown } from './Countdown';
import { LiveRaceTracker } from './LiveRaceTracker';
import { WeekendSchedule } from './WeekendSchedule';

export function WeekendHero({
  eyebrow,
  title,
  subtitle,
  countdownTargetMs,
  circuitCoverSrc,
  circuitCoverVariants,
  circuitCoverCredit,
  sessions,
  circuitTimeZone,
  weather,
  isLive = false,
  seasonComplete = false,
  season,
  seasonHref,
  resultsHref,
  clinchLine,
  brand,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  countdownTargetMs: number | null;
  circuitCoverSrc: string | null;
  /** WebP variants of the cover (media system) so phones get a smaller file. */
  circuitCoverVariants?: ReadonlyArray<{ w: number; src: string }>;
  /** Credit for a license-checked cover photo; CC BY / BY-SA require it on screen. */
  circuitCoverCredit?: MediaAttribution | null;
  sessions: WeekendSessionChip[];
  /** Circuit's IANA timezone (data/circuits/facts.ts) — shown as secondary reference under each session's visitor-local time. */
  circuitTimeZone?: string | null;
  weather?: CircuitWeather | null;
  /** True while the current session falls within RACE_LIVE_WINDOW_MS — swaps the countdown for LiveRaceTracker. */
  isLive?: boolean;
  /** True once every round of the season has completed (off-season idle state). */
  seasonComplete?: boolean;
  /** Season year displayed in the season-complete status label. */
  season?: number;
  /** Link to the completed season standings page. */
  seasonHref?: string;
  /** Round page of the race on screen (race-day panel links there after the flag). */
  resultsHref?: string;
  /** Optional mathematically derived championship-clinching scenario for pre-race (`before`) phase. */
  clinchLine?: string | null;
  /** Apex brand band at the top of the hero. */
  brand?: ReactNode;
}) {
  const t = useTranslations('ui.home');
  const locale = useLocale();
  // First practice, sprint (if any), qualifying and race, in chronological order.
  const featuredSessions = sessions
    .filter((s) => ['fp1', 'sprint', 'qualifying', 'race'].includes(s.id))
    .sort((a, b) => a.startMs - b.startMs);
  const bar = featuredSessions.length > 0 ? featuredSessions : sessions.slice(0, 3);

  return (
    <section
      data-capture="weekend-hero"
      className="relative -mx-5 min-h-[520px] overflow-hidden md:-mx-8 md:min-h-[640px] lg:-mx-16"
    >
      {circuitCoverSrc ? (
        <ApexImage
          src={circuitCoverSrc}
          alt=""
          fill
          priority
          kind="circuit"
          sizes="100vw"
          variants={circuitCoverVariants}
          className="pointer-events-none object-cover object-center"
        />
      ) : (
        <span
          aria-hidden
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 80% 60% at 50% 30%, color-mix(in oklab, var(--accent) 22%, transparent), transparent 70%)',
          }}
        />
      )}
      <span aria-hidden className="apex-progressive-blur" />
      <span aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a0a0a] via-[#0a0a0a]/55 to-black/20" />
      <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#0a0a0a] to-transparent" />
      {/* top shade so the brand band reads on any photo */}
      <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/60 to-transparent" />
      {/* outlined APEX watermark: brand presence in the hero's empty upper right */}
      <span
        aria-hidden
        className="pointer-events-none absolute -right-6 top-16 hidden select-none font-condensed text-[13rem] font-bold italic leading-none tracking-tighter text-transparent opacity-70 lg:block xl:text-[16rem]"
        style={{ fontFamily: 'var(--font-condensed)', WebkitTextStroke: '1px rgba(255,255,255,0.09)' }}
      >
        APEX
      </span>

      {brand ? <div className="absolute inset-x-0 top-0 z-10 px-5 pt-6 md:px-8 md:pt-8 lg:px-16">{brand}</div> : null}

      <div className="relative z-10 flex min-h-[520px] flex-col justify-end px-5 pb-8 pt-32 md:min-h-[640px] md:px-8 md:pb-10 md:pt-40 lg:px-16">
        <div className="flex flex-wrap items-center gap-3">
          <span className="label-caps rounded-full border border-white/10 bg-black/40 px-2.5 py-0.5 text-accent backdrop-blur-md">{eyebrow}</span>
          {weather ? (
            <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-2.5 py-0.5 text-xs text-text-mid backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-semibold text-text-hi">{weather.temperatureC}°C</span>
              <span>·</span>
              <span>{weatherSummary(weather.weatherCode, weather.summary, locale)}</span>
              {weather.windKmh ? <span>· {t('wind', { kmh: weather.windKmh })}</span> : null}
            </div>
          ) : null}
        </div>
        <h1
          lang={locale}
          className="display-hero mt-2 max-w-[18ch] italic leading-[0.86] text-text-hi"
        >
          {displayUpper(title, locale)}
        </h1>
        {subtitle ? <p className="data-tabular mt-2 text-text-mid">{subtitle}</p> : null}
        {clinchLine && !isLive ? (
          <p className="mt-3 inline-flex w-fit max-w-2xl items-center gap-2 rounded-full border border-accent/40 bg-black/55 px-3.5 py-1.5 font-mono text-xs text-text-hi backdrop-blur-md">
            <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
            <span>{clinchLine}</span>
          </p>
        ) : null}

        <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          {isLive ? (
            <LiveRaceTracker startMs={countdownTargetMs} resultsHref={resultsHref} />
          ) : seasonComplete ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="label-caps rounded-full border border-white/15 bg-black/50 px-3.5 py-2 text-text-hi backdrop-blur-md">
                {season ? t('seasonComplete', { season }) : t('seasonFallback')}
              </span>
              {seasonHref ? (
                <Link
                  href={seasonHref}
                  className="apex-cta-glass label-caps min-h-11 px-4 py-2 text-[11px] text-text-hi"
                >
                  {t('viewSeasonStandings')}
                  <span aria-hidden>→</span>
                </Link>
              ) : null}
            </div>
          ) : countdownTargetMs ? (
            <Countdown targetMs={countdownTargetMs} />
          ) : (
            <span className="label-caps text-text-low">{t('scheduleTbc')}</span>
          )}
          <WeekendSchedule sessions={bar} circuitTimeZone={circuitTimeZone} />
        </div>
      </div>

      {circuitCoverSrc && circuitCoverCredit ? (
        <MediaCredit
          attribution={circuitCoverCredit}
          className="absolute bottom-1.5 right-5 z-20 max-w-[calc(100%-2.5rem)] md:right-8 lg:right-16"
        />
      ) : null}
    </section>
  );
}
