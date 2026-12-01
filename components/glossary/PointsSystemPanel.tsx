'use client';

import { useId, useState, type KeyboardEvent } from 'react';
import { useLocale } from 'next-intl';
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m, useReducedMotion } from 'framer-motion';
import {
  GP_POINTS_LADDER,
  SCORING_ERAS,
  SHORTENED_RACE_TIERS,
  SPRINT_POINTS_LADDER,
  seasonPointsCeiling,
  simulateConsistentSeason,
  type PodiumTier,
  type PointsRecordsSummary,
} from '@/data/glossary/points';
import { APEX_MOTION } from '@/lib/motion';

type LadderTab = 'gp' | 'sprint' | 'shortened';
type SimMode = 'driver' | 'constructor';

export interface PointsSystemPanelProps {
  season: number;
  gpCount: number;
  sprintCount: number;
  records: PointsRecordsSummary;
}

function formatPts(value: number, isTr: boolean): string {
  return value.toLocaleString(isTr ? 'tr-TR' : 'en-GB', {
    maximumFractionDigits: 1,
  });
}

function tierBadgeClass(tier: PodiumTier): string {
  switch (tier) {
    case 'gold':
      return 'border-amber-400/45 bg-amber-400/15 text-amber-200';
    case 'silver':
      return 'border-slate-300/35 bg-slate-200/12 text-slate-100';
    case 'bronze':
      return 'border-orange-400/35 bg-orange-500/15 text-orange-200';
    default:
      return 'border-white/[0.1] bg-white/[0.04] text-text-mid';
  }
}

function tierBarColor(tier: PodiumTier, active: boolean): string {
  if (active) return 'var(--accent)';
  switch (tier) {
    case 'gold':
      return '#eab308';
    case 'silver':
      return '#cbd5e1';
    case 'bronze':
      return '#f97316';
    default:
      return 'rgba(255,255,255,0.34)';
  }
}

/**
 * Interactive Formula 1 Points System, Season Math Simulator & Records panel
 * for `/tech-glossary`. Matches the dark cinematic editorial shell of
 * RegulationErasPanel and TyreThermalWindows.
 */
export function PointsSystemPanel({
  season,
  gpCount,
  sprintCount,
  records,
}: PointsSystemPanelProps) {
  const uid = useId();
  const locale = useLocale();
  const isTr = locale === 'tr';
  const reduceMotion = useReducedMotion() ?? false;

  const [tab, setTab] = useState<LadderTab>('gp');
  const [simMode, setSimMode] = useState<SimMode>('driver');
  const [selectedPos, setSelectedPos] = useState<number>(1);
  const [eraIndex, setEraIndex] = useState<number>(SCORING_ERAS.length - 1);

  const ceiling = seasonPointsCeiling(gpCount, sprintCount);
  const sim = simulateConsistentSeason(selectedPos, simMode, gpCount, sprintCount);
  const activeEra = SCORING_ERAS.at(eraIndex) ?? SCORING_ERAS[SCORING_ERAS.length - 1];
  const ladder = tab === 'sprint' ? SPRINT_POINTS_LADDER : GP_POINTS_LADDER;
  const maxBarPts = tab === 'sprint' ? 8 : 25;

  const copy = isTr
    ? {
        eyebrow: 'Sportif Yönetmelik · Puanlama',
        title: 'Şampiyonanın Para Birimi',
        intro:
          'Formula 1 puan cetveli sıradan bir sıralama değildir: birincilik (25) ile ikincilik (18) arasındaki 7 puanlık uçurum, güvenli ikinci sırayı değil kazanmak için risk almayı ödüllendirir.',
        calendarChip: `${String(season)} · ${String(ceiling.gpCount)} GP + ${String(ceiling.sprintCount)} Sprint`,
        tabGp: 'Grand Prix (İlk 10)',
        tabSprint: 'Sprint (İlk 8)',
        tabShortened: 'Kısalan Yarış (%)',
        tabsAria: 'Puan cetveli görünümü',
        rule2025: '2025+ kuralı: En hızlı tur (+1) bonusu kaldırıldı. Eşit puanda en çok galibiyet belirleyicidir.',
        cliffNote: 'Zafer eşiği: P1–P2 farkı 7 puan',
        sprintNote: 'Sprint cetveli her sırada -1 düşer; cumartesi temposunu ödüllendirir ama pazarın önüne geçmez.',
        shortenedIntro:
          'FIA Sportif Yönetmeliği Madde 6.5 uyarınca %75 mesafeden önce kırmızı bayrakla biten yarışlarda puanlar kademeli dağıtılır:',
        simTitle: 'Sezon Tavanı ve İstikrar Simülatörü',
        modeDriver: 'Sürücü',
        modeConstructor: 'Takım (2 Araç)',
        modeAria: 'Şampiyona simülatörü modu',
        ceilingLabel: 'Teorik sezon tavanı',
        weekendMaxLabel: 'Sprint hafta sonu tavanı',
        gpShareLabel: 'Grand Prix payı',
        sprintShareLabel: 'Sprint payı',
        whatIfLabel:
          simMode === 'driver'
            ? `Her yarış ve sprintte P${String(selectedPos)} bitirirsen`
            : `İki araç her hafta sonu P${String(selectedPos)}–P${String(selectedPos + 1)} bitirirse`,
        perGpUnit: 'puan / GP',
        perSprintUnit: 'puan / Sprint',
        ofCeiling: `tavanın %${formatPts(sim.sharePct, true)}'i`,
        posPickerAria: 'Simüle edilecek finiş sırasını seç',
        recordsHeading: 'Tarihsel Puan Rekorları',
        recordsSub: `F1DB arşivi · 1950–${String(records.indexThroughSeason)}`,
        recSingleDriver: 'Tek Sezon · Sürücü',
        recSingleConstructor: 'Tek Sezon · Takım',
        recCareerDriver: 'Tüm Zamanlar · Kariyer',
        recMargin: 'En Dar Şampiyonluk Farkı',
        recMarginSub: `${records.narrowestMargin.winner} vs ${records.narrowestMargin.runnerUp} · ${String(records.narrowestMargin.season)}`,
        recMarginFoot: 'Monako yarım puanı',
        recVerstappenFoot: '620 puanın %92,7’si',
        erasHeading: 'Puan Sisteminin Evrimi (1950–Günümüz)',
        erasNote: 'Farklı dönemlerin ham kariyer puanları doğrudan kıyaslanamaz: 1950’de bir zafer 8 puandı, bugün 25.',
        erasAria: 'Puanlama dönemleri',
        droppedYes: 'En iyi yarışlar sayılır',
        droppedNo: 'Tüm yarışlar sayılır',
        flYes: '+1 En Hızlı Tur',
        flNo: 'En Hızlı Tur bonusu yok',
        scoringSlots: `İlk ${String(activeEra.scoringSlots)} puan alır`,
        pts: 'PUAN',
        ptsShort: 'P',
      }
    : {
        eyebrow: 'Sporting Regulations · Scoring',
        title: 'The Championship Currency',
        intro:
          'Formula 1’s scoring ladder is engineered to punish complacency: the 7-point cliff between P1 (25) and P2 (18) forces drivers to attack for victory rather than cruise home in second.',
        calendarChip: `${String(season)} · ${String(ceiling.gpCount)} GP + ${String(ceiling.sprintCount)} Sprint`,
        tabGp: 'Grand Prix (Top 10)',
        tabSprint: 'Sprint (Top 8)',
        tabShortened: 'Shortened Race (%)',
        tabsAria: 'Points ladder view',
        rule2025: '2025+ rule: Fastest-lap (+1) bonus abolished. Point ties are broken on countback (most wins).',
        cliffNote: 'Victory cliff: 7-point drop from P1 to P2',
        sprintNote: 'Sprint points descend linearly by -1 per slot — rewarding Saturday aggression without eclipsing Sunday.',
        shortenedIntro:
          'Under FIA Sporting Regulations Article 6.5, races suspended before 75% distance award scaled points:',
        simTitle: 'Season Ceiling & Consistency Simulator',
        modeDriver: 'Driver',
        modeConstructor: 'Constructor (2 Cars)',
        modeAria: 'Championship simulator mode',
        ceilingLabel: 'Theoretical season ceiling',
        weekendMaxLabel: 'Max Sprint weekend',
        gpShareLabel: 'Grand Prix share',
        sprintShareLabel: 'Sprint share',
        whatIfLabel:
          simMode === 'driver'
            ? `Finish P${String(selectedPos)} in every GP & Sprint`
            : `Finish P${String(selectedPos)}–P${String(selectedPos + 1)} every weekend`,
        perGpUnit: 'pts / GP',
        perSprintUnit: 'pts / Sprint',
        ofCeiling: `${formatPts(sim.sharePct, false)}% of ceiling`,
        posPickerAria: 'Choose simulated finishing position',
        recordsHeading: 'Verified Points Records',
        recordsSub: `F1DB archive · 1950–${String(records.indexThroughSeason)}`,
        recSingleDriver: 'Single Season · Driver',
        recSingleConstructor: 'Single Season · Team',
        recCareerDriver: 'All-Time Career Points',
        recMargin: 'Narrowest Title Margin',
        recMarginSub: `${records.narrowestMargin.winner} vs ${records.narrowestMargin.runnerUp} · ${String(records.narrowestMargin.season)}`,
        recMarginFoot: 'Monaco half-points decider',
        recVerstappenFoot: '92.7% of 620 available',
        erasHeading: 'Evolution of Scoring (1950–Present)',
        erasNote: 'Raw career points cannot be compared 1:1 across eras: a win paid 8 points in 1950 and pays 25 today.',
        erasAria: 'Scoring eras',
        droppedYes: 'Dropped scores active',
        droppedNo: 'Every race counts',
        flYes: '+1 Fastest Lap',
        flNo: 'No Fastest Lap bonus',
        scoringSlots: `Top ${String(activeEra.scoringSlots)} score`,
        pts: 'PTS',
        ptsShort: 'PTS',
      };

  // Contextual editorial verdict for the simulated season tally
  let simVerdict: string;
  if (simMode === 'driver') {
    if (selectedPos === 1) {
      simVerdict = isTr
        ? `Kusursuz süpürme: ${formatPts(sim.total, true)} puan, Verstappen’in 2023 rekorunun (575) bile üzerinde teorik zirve.`
        : `A perfect sweep: ${formatPts(sim.total, false)} pts — the theoretical ceiling, clearing even Verstappen’s 575-point 2023 benchmark.`;
    } else if (selectedPos === 2) {
      simVerdict = isTr
        ? `Tek bir yarış bile kazanmadan ${formatPts(sim.total, true)} puan — modern 25 puanlık dönemin çoğu şampiyonunu geçecek bir istikrar.`
        : `${formatPts(sim.total, false)} pts without a single victory — consistency strong enough to outscore most modern-era champions.`;
    } else if (selectedPos <= 4) {
      simVerdict = isTr
        ? `Her hafta sonu ilk 4’te kalmak (${formatPts(sim.total, true)} puan) takımlar şampiyonası mücadelesinin omurgasını kurar.`
        : `Banking top-four finishes every weekend (${formatPts(sim.total, false)} pts) anchors a front-running constructors’ campaign.`;
    } else if (selectedPos <= 7) {
      simVerdict = isTr
        ? `Orta sıranın lider temposu: ${formatPts(sim.total, true)} puanla üst sıra takımlarını zorlayan istikrar.`
        : `Best-of-the-rest rhythm: ${formatPts(sim.total, false)} pts keeps pressure on the front four all year.`;
    } else {
      simVerdict = isTr
        ? `Son puan barajında tutunmak: Sprintlerde puan kaybı (P9–P10 = 0) nedeniyle sezon toplamı ${formatPts(sim.total, true)} puanda kalır.`
        : `Living on the cutoff: because Sprints only pay the top 8, finishing P${String(selectedPos)} caps the season at ${formatPts(sim.total, false)} pts.`;
    }
  } else if (selectedPos === 1) {
    simVerdict = isTr
      ? `Her hafta sonu 1–2 finiş: ${formatPts(sim.total, true)} puan. Red Bull’un 2023 rekoru (860) bu tavanın %${formatPts(Math.round((860 / sim.maxTotal) * 1000) / 10, true)}’ine denk gelir.`
      : `A 1–2 lockout every weekend yields ${formatPts(sim.total, false)} pts. Red Bull’s 2023 record (860) represents ${formatPts(Math.round((860 / sim.maxTotal) * 1000) / 10, false)}% of this ceiling.`;
  } else if (selectedPos <= 3) {
    simVerdict = isTr
      ? `İki araçla düzenli podyum (${formatPts(sim.total, true)} puan) neredeyse her sezonda Takımlar Şampiyonluğu için yarışır.`
      : `Consistent dual-car podiums (${formatPts(sim.total, false)} pts) keep a constructor firmly in the title hunt.`;
  } else {
    simVerdict = isTr
      ? `İki aracın aynı anda puan barajında kalması (${formatPts(sim.total, true)} puan) orta sıra bütçe savaşında milyonlarca dolarlık sıralama farkı yaratır.`
      : `Bringing both cars home in the points (${formatPts(sim.total, false)} pts) decides millions in midfield constructors’ standings.`;
  }

  const onEraKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setEraIndex((i) => Math.min(SCORING_ERAS.length - 1, i + 1));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setEraIndex((i) => Math.max(0, i - 1));
    }
  };

  const activeCeiling = simMode === 'driver' ? ceiling.driverMax : ceiling.constructorMax;
  const activeWeekendMax = simMode === 'driver' ? ceiling.driverWeekendMax : ceiling.constructorWeekendMax;
  const activeGpShare = simMode === 'driver' ? ceiling.gpDriverMax : ceiling.gpConstructorMax;
  const activeSprintShare = simMode === 'driver' ? ceiling.sprintDriverMax : ceiling.sprintConstructorMax;
  const gpSharePct = Math.round((activeGpShare / activeCeiling) * 100);

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <section
          id="points"
          data-capture="glossary-points-panel"
          aria-labelledby={`${uid}-title`}
          className="relative isolate overflow-hidden rounded-[26px] border border-white/[0.09] bg-[linear-gradient(180deg,rgba(255,255,255,0.045)_0%,rgba(20,20,20,0.92)_42%,rgba(14,14,14,0.98)_100%)] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] sm:p-7"
        >
          {/* Specular top highlight rim */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-px"
            style={{
              background:
                'linear-gradient(90deg, transparent 4%, rgba(255,24,1,0.55) 26%, rgba(255,255,255,0.22) 55%, transparent 94%)',
            }}
          />
          {/* Restrained ambient glow — warm gold + crimson */}
          <div
            aria-hidden
            className="pointer-events-none absolute -top-32 left-[-4rem] -z-10 h-72 w-[26rem] rounded-full opacity-[0.12] blur-[100px]"
            style={{ background: 'radial-gradient(circle, #eab308 0%, transparent 72%)' }}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-32 right-[-4rem] -z-10 h-72 w-[26rem] rounded-full opacity-[0.13] blur-[100px]"
            style={{ background: 'radial-gradient(circle, var(--accent) 0%, transparent 72%)' }}
          />

          {/* Header */}
          <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-text-mid">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                {copy.eyebrow}
              </span>
              <h2
                id={`${uid}-title`}
                className="mt-3 font-condensed text-[clamp(1.75rem,3.2vw,2.45rem)] font-bold uppercase leading-[0.94] tracking-tight text-text-hi"
                style={{ fontFamily: 'var(--font-condensed)' }}
              >
                {copy.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-text-mid sm:text-[15px]">{copy.intro}</p>
            </div>

            <div className="inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-white/[0.1] bg-black/40 px-3.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-text-hi sm:self-end">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden />
              <span className="tabular-nums">{copy.calendarChip}</span>
            </div>
          </header>

          {/* Main Interactive Split Workbench */}
          <div className="mt-6 grid gap-5 lg:mt-7 lg:grid-cols-12 lg:gap-6">
            {/* Left 7 cols: Points Distribution Ladder */}
            <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-black/35 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:p-5 lg:col-span-7">
              {/* Segmented Tab Bar */}
              <div
                role="tablist"
                aria-label={copy.tabsAria}
                className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.08] bg-white/[0.025] p-1"
              >
                {(
                  [
                    ['gp', copy.tabGp],
                    ['sprint', copy.tabSprint],
                    ['shortened', copy.tabShortened],
                  ] as const
                ).map(([id, label]) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setTab(id);
                      }}
                      className={[
                        'relative flex min-h-[44px] items-center justify-center rounded-lg px-2 py-1.5 text-center font-mono text-[11px] font-semibold uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:text-xs',
                        active ? 'text-white' : 'text-text-mid hover:text-text-hi',
                      ].join(' ')}
                    >
                      {active ? (
                        <m.span
                          layoutId={`${uid}-ladder-tab`}
                          transition={reduceMotion ? APEX_MOTION.reduced : APEX_MOTION.snappy}
                          className="absolute inset-0 rounded-lg border border-white/15 bg-white/[0.1]"
                        />
                      ) : null}
                      <span className="relative z-10 leading-tight">{label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Ladder Body */}
              <AnimatePresence mode="wait" initial={false}>
                {tab === 'shortened' ? (
                  <m.div
                    key="shortened"
                    initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: reduceMotion ? 0 : -6 }}
                    transition={reduceMotion ? APEX_MOTION.reduced : APEX_MOTION.snappy}
                    className="flex flex-col gap-3"
                  >
                    <p className="text-xs leading-relaxed text-text-mid sm:text-sm">
                      {copy.shortenedIntro}
                    </p>
                    <div className="flex flex-col gap-2.5">
                      {SHORTENED_RACE_TIERS.map((tier) => (
                        <div
                          key={tier.id}
                          className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold uppercase tracking-wider text-text-hi">
                              {isTr ? tier.rangeTr : tier.rangeEn}
                            </span>
                            <span className="font-mono text-[11px] font-semibold tabular-nums text-accent-text">
                              P1 = {tier.scale[0]} {copy.pts}
                            </span>
                          </div>
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {tier.scale.map((pts, idx) => (
                              <span
                                key={`${tier.id}-${String(idx)}`}
                                className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-black/45 px-2 py-1 font-mono text-[11px] tabular-nums"
                              >
                                <span className="text-text-low">P{idx + 1}</span>
                                <span className="font-bold text-text-hi">{pts}</span>
                              </span>
                            ))}
                          </div>
                          <p className="mt-2 text-xs text-text-low">
                            {isTr ? tier.noteTr : tier.noteEn}
                          </p>
                        </div>
                      ))}
                    </div>
                  </m.div>
                ) : (
                  <m.div
                    key={tab}
                    initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: reduceMotion ? 0 : -6 }}
                    transition={reduceMotion ? APEX_MOTION.reduced : APEX_MOTION.snappy}
                    className="flex flex-col gap-1.5"
                  >
                    {ladder.map((slot) => {
                      const isSelected = selectedPos === slot.position;
                      const widthRatio = slot.points / maxBarPts;
                      const isVictoryCliff = tab === 'gp' && slot.position === 2;
                      return (
                        <button
                          key={slot.position}
                          type="button"
                          onClick={() => {
                            setSelectedPos(slot.position);
                          }}
                          aria-pressed={isSelected}
                          className={[
                            'group relative flex min-h-[44px] w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
                            isSelected
                              ? 'border-accent/50 bg-accent/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                              : 'border-white/[0.05] bg-white/[0.018] hover:border-white/[0.15] hover:bg-white/[0.04]',
                          ].join(' ')}
                        >
                          {/* Position Medal Pill */}
                          <span
                            className={`flex h-7 w-9 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold tabular-nums ${tierBadgeClass(slot.tier)}`}
                          >
                            P{slot.position}
                          </span>

                          {/* Proportional Telemetry Bar */}
                          <div className="min-w-0 flex-1">
                            <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                              <m.span
                                initial={false}
                                animate={{ scaleX: widthRatio }}
                                transition={reduceMotion ? APEX_MOTION.reduced : APEX_MOTION.spring}
                                className="block h-full w-full origin-left rounded-full"
                                style={{ backgroundColor: tierBarColor(slot.tier, isSelected) }}
                              />
                            </div>
                          </div>

                          {/* Gap-to-ahead delta */}
                          <div className="flex w-12 shrink-0 justify-end">
                            {slot.gapToAhead !== null ? (
                              <span
                                className={[
                                  'rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums',
                                  isVictoryCliff
                                    ? 'border border-accent/40 bg-accent/15 text-accent-text'
                                    : 'text-text-low',
                                ].join(' ')}
                                title={isVictoryCliff ? copy.cliffNote : undefined}
                              >
                                {slot.gapToAhead}
                              </span>
                            ) : (
                              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
                                MAX
                              </span>
                            )}
                          </div>

                          {/* Points Readout */}
                          <div className="flex w-16 shrink-0 items-baseline justify-end gap-1">
                            <span
                              className="font-condensed text-2xl font-bold tabular-nums leading-none text-white"
                              style={{ fontFamily: 'var(--font-condensed)' }}
                            >
                              {slot.points}
                            </span>
                            <span className="font-mono text-[10px] font-semibold uppercase text-text-low">
                              {copy.ptsShort}
                            </span>
                          </div>
                        </button>
                      );
                    })}

                    <p className="mt-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 font-mono text-[11px] leading-relaxed text-text-mid">
                      {tab === 'gp' ? copy.rule2025 : copy.sprintNote}
                    </p>
                  </m.div>
                )}
              </AnimatePresence>
            </div>

            {/* Right 5 cols: Season Ceiling + Interactive Consistency Simulator */}
            <div className="flex flex-col gap-4 lg:col-span-5">
              {/* Season Ceiling Spotlight Card */}
              <div className="relative overflow-hidden rounded-2xl border border-white/[0.12] bg-[linear-gradient(145deg,rgba(255,24,1,0.12)_0%,rgba(20,20,24,0.92)_46%,rgba(12,12,15,0.98)_100%)] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-text-mid">
                    {copy.ceilingLabel}
                  </span>
                  {/* Driver vs Constructor segmented toggle */}
                  <div
                    role="group"
                    aria-label={copy.modeAria}
                    className="inline-flex rounded-lg border border-white/[0.1] bg-black/50 p-0.5"
                  >
                    {(
                      [
                        ['driver', copy.modeDriver],
                        ['constructor', copy.modeConstructor],
                      ] as const
                    ).map(([mId, label]) => {
                      const active = simMode === mId;
                      return (
                        <button
                          key={mId}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setSimMode(mId);
                          }}
                          className={[
                            'min-h-[32px] rounded-md px-2.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
                            active ? 'bg-accent text-white' : 'text-text-mid hover:text-white',
                          ].join(' ')}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Monumental Season Max Figure */}
                <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                  <div className="flex items-baseline gap-2">
                    <span
                      className="font-condensed text-[clamp(2.8rem,5vw,4rem)] font-bold italic tabular-nums leading-[0.88] tracking-tight text-white"
                      style={{ fontFamily: 'var(--font-condensed)' }}
                    >
                      {formatPts(activeCeiling, isTr)}
                    </span>
                    <span className="font-mono text-xs font-bold uppercase tracking-widest text-accent-text">
                      {copy.pts}
                    </span>
                  </div>
                  <div className="rounded-xl border border-white/[0.1] bg-black/45 px-3 py-2 text-right">
                    <span className="block font-mono text-[10px] uppercase tracking-wider text-text-low">
                      {copy.weekendMaxLabel}
                    </span>
                    <span className="font-condensed text-xl font-bold tabular-nums text-white" style={{ fontFamily: 'var(--font-condensed)' }}>
                      {activeWeekendMax} {copy.pts}
                    </span>
                  </div>
                </div>

                {/* GP vs Sprint Split Bar */}
                <div className="mt-4">
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <span
                      className="h-full bg-accent transition-all duration-300"
                      style={{ width: `${String(gpSharePct)}%` }}
                    />
                    <span
                      className="h-full bg-amber-400 transition-all duration-300"
                      style={{ width: `${String(100 - gpSharePct)}%` }}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-text-mid">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-accent" aria-hidden />
                      {copy.gpShareLabel}: <strong className="text-text-hi">{formatPts(activeGpShare, isTr)}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden />
                      {copy.sprintShareLabel}: <strong className="text-text-hi">{formatPts(activeSprintShare, isTr)}</strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Interactive Consistency Simulator Card */}
              <div className="flex flex-1 flex-col justify-between gap-4 rounded-2xl border border-white/[0.08] bg-black/35 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:p-5">
                <div>
                  <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-text-low">
                    {copy.simTitle}
                  </span>
                  <p className="mt-1 text-sm font-medium text-text-hi">{copy.whatIfLabel}</p>

                  {/* 10-slot tactile position picker */}
                  <div
                    role="group"
                    aria-label={copy.posPickerAria}
                    className="mt-3 grid grid-cols-5 gap-1.5"
                  >
                    {GP_POINTS_LADDER.map((slot) => {
                      const active = selectedPos === slot.position;
                      return (
                        <button
                          key={slot.position}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setSelectedPos(slot.position);
                          }}
                          className={[
                            'min-h-[40px] rounded-lg border font-mono text-xs font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
                            active
                              ? 'border-accent bg-accent/20 text-white'
                              : 'border-white/[0.08] bg-white/[0.025] text-text-mid hover:border-white/20 hover:text-white',
                          ].join(' ')}
                        >
                          P{slot.position}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Simulated Readout */}
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <span
                        className="font-condensed text-4xl font-bold italic tabular-nums leading-none text-white"
                        style={{ fontFamily: 'var(--font-condensed)' }}
                      >
                        {formatPts(sim.total, isTr)}
                      </span>
                      <span className="font-mono text-[11px] font-bold uppercase text-text-mid">
                        {copy.pts}
                      </span>
                    </div>
                    <span className="rounded-full border border-white/10 bg-black/50 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-accent-text">
                      {copy.ofCeiling}
                    </span>
                  </div>

                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <m.span
                      initial={false}
                      animate={{ scaleX: Math.min(1, sim.sharePct / 100) }}
                      transition={reduceMotion ? APEX_MOTION.reduced : APEX_MOTION.spring}
                      className="block h-full w-full origin-left rounded-full bg-accent"
                    />
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] tabular-nums text-text-low">
                    <span>
                      <strong className="text-text-hi">{sim.perGp}</strong> {copy.perGpUnit}
                    </span>
                    <span>
                      <strong className="text-text-hi">{sim.perSprint}</strong> {copy.perSprintUnit}
                    </span>
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-text-mid">{simVerdict}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Verified Points Records Strip */}
          <div className="mt-6 lg:mt-7">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-text-mid">
                {copy.recordsHeading}
              </h3>
              <span className="font-mono text-[11px] text-text-low">{copy.recordsSub}</span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {/* Record 1: Single Season Driver */}
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-text-low">
                  {copy.recSingleDriver}
                </span>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span
                    className="font-condensed text-3xl font-bold italic tabular-nums leading-none text-white sm:text-4xl"
                    style={{ fontFamily: 'var(--font-condensed)' }}
                  >
                    {formatPts(records.singleSeasonDriver.points, isTr)}
                  </span>
                  <span className="font-mono text-[10px] font-bold uppercase text-amber-300">
                    {copy.pts}
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold text-text-hi">
                  {records.singleSeasonDriver.name}
                  <span className="ml-1.5 font-mono text-xs font-normal text-text-mid">
                    ({String(records.singleSeasonDriver.season)})
                  </span>
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-text-low">{copy.recVerstappenFoot}</p>
              </div>

              {/* Record 2: Single Season Constructor */}
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-text-low">
                  {copy.recSingleConstructor}
                </span>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span
                    className="font-condensed text-3xl font-bold italic tabular-nums leading-none text-white sm:text-4xl"
                    style={{ fontFamily: 'var(--font-condensed)' }}
                  >
                    {formatPts(records.singleSeasonConstructor.points, isTr)}
                  </span>
                  <span className="font-mono text-[10px] font-bold uppercase text-accent-text">
                    {copy.pts}
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold text-text-hi">
                  {records.singleSeasonConstructor.name}
                  <span className="ml-1.5 font-mono text-xs font-normal text-text-mid">
                    ({String(records.singleSeasonConstructor.season)})
                  </span>
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-text-low">
                  21 / 22 GP
                </p>
              </div>

              {/* Record 3: Career Points Leader (dynamic from F1DB) */}
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-text-low">
                  {copy.recCareerDriver}
                </span>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span
                    className="font-condensed text-3xl font-bold italic tabular-nums leading-none text-white sm:text-4xl"
                    style={{ fontFamily: 'var(--font-condensed)' }}
                  >
                    {formatPts(records.careerDriver.points, isTr)}
                  </span>
                  <span className="font-mono text-[10px] font-bold uppercase text-text-mid">
                    {copy.pts}
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold text-text-hi">{records.careerDriver.name}</p>
                <p className="mt-0.5 font-mono text-[11px] text-text-low">
                  F1DB · ≤ {String(records.indexThroughSeason)}
                </p>
              </div>

              {/* Record 4: Narrowest Title Margin */}
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-text-low">
                  {copy.recMargin}
                </span>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span
                    className="font-condensed text-3xl font-bold italic tabular-nums leading-none text-white sm:text-4xl"
                    style={{ fontFamily: 'var(--font-condensed)' }}
                  >
                    {formatPts(records.narrowestMargin.margin, isTr)}
                  </span>
                  <span className="font-mono text-[10px] font-bold uppercase text-amber-300">
                    {copy.pts}
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold text-text-hi">{copy.recMarginSub}</p>
                <p className="mt-0.5 font-mono text-[11px] text-text-low">{copy.recMarginFoot}</p>
              </div>
            </div>
          </div>

          {/* Interactive Scoring Era Evolution Strip */}
          <div className="mt-6 rounded-2xl border border-white/[0.08] bg-black/30 p-4 sm:p-5 lg:mt-7">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <h3 className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-text-mid">
                {copy.erasHeading}
              </h3>
              <p className="text-xs text-text-low">{copy.erasNote}</p>
            </div>

            <div
              role="tablist"
              aria-label={copy.erasAria}
              onKeyDown={onEraKey}
              className="mt-4 grid grid-cols-3 gap-1.5 sm:grid-cols-6"
            >
              {SCORING_ERAS.map((era, i) => {
                const active = i === eraIndex;
                return (
                  <button
                    key={era.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setEraIndex(i);
                    }}
                    className={[
                      'flex min-h-[48px] flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
                      active
                        ? 'border-accent/50 bg-accent/[0.12] text-white'
                        : 'border-white/[0.07] bg-white/[0.02] text-text-mid hover:border-white/20 hover:text-text-hi',
                    ].join(' ')}
                  >
                    <span
                      className="font-condensed text-lg font-bold italic leading-none tabular-nums"
                      style={{ fontFamily: 'var(--font-condensed)' }}
                    >
                      {era.shortLabel}
                    </span>
                    <span className="mt-1 font-mono text-[10px] tabular-nums text-text-low">
                      P1={era.winPoints}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Selected Era Story Card */}
            <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-accent-text">
                    {activeEra.span} · {activeEra.scale}
                  </span>
                  <h4 className="mt-1 text-base font-semibold text-text-hi">
                    {isTr ? activeEra.titleTr : activeEra.titleEn}
                  </h4>
                </div>
                <div className="flex flex-wrap gap-1.5 font-mono text-[10px] uppercase tracking-wider">
                  <span className="rounded-full border border-white/10 bg-black/45 px-2.5 py-1 text-text-mid">
                    {copy.scoringSlots}
                  </span>
                  <span className="rounded-full border border-white/10 bg-black/45 px-2.5 py-1 text-text-mid">
                    {activeEra.droppedScores ? copy.droppedYes : copy.droppedNo}
                  </span>
                  <span className="rounded-full border border-white/10 bg-black/45 px-2.5 py-1 text-text-mid">
                    {activeEra.fastestLapBonus ? copy.flYes : copy.flNo}
                  </span>
                </div>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-text-mid">
                {isTr ? activeEra.storyTr : activeEra.storyEn}
              </p>
            </div>
          </div>
        </section>
      </MotionConfig>
    </LazyMotion>
  );
}
